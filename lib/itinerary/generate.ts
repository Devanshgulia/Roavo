/* eslint-disable @typescript-eslint/no-explicit-any */
import { Destination } from '@/types/travel';
import { extractJSONFromResponse } from '@/lib/utils/ai-response-filter';
import { AI_MODELS, createChatCompletion } from '@/lib/utils/ai-fallback';

// Groq counts prompt + max_tokens against 8,000 tokens a minute, so one request
// can't hold a long trip. The first request returns the trip details plus the
// first few days; later requests only add more days.
const MAX_OUTPUT_TOKENS = 5000;
const DAYS_IN_FIRST_REQUEST = 4;
const DAYS_PER_EXTRA_REQUEST = 7;
const MAX_FAILURES = 2;

export interface ItineraryRequest {
  tripBrief: string;
  destinations: Destination[];
  startDate: string;
  tripDuration: number;
  activitiesPerDay: number;
  departureLocation?: string;
}

interface DayPlan {
  day: number;
  date: string;
  destination: string;
}

// Works out the date and city of each day in code, so the AI can't get them wrong.
function planDays(destinations: Destination[], startDate: string, tripDuration: number): DayPlan[] {
  const cities = destinations.flatMap(d => Array<string>(Math.max(1, Number(d.duration) || 1)).fill(d.name));
  return Array.from({ length: tripDuration }, (_, i) => {
    const date = new Date(startDate);
    date.setUTCDate(date.getUTCDate() + i);
    return {
      day: i + 1,
      date: date.toISOString().split('T')[0],
      destination: cities[i] ?? cities[cities.length - 1],
    };
  });
}

const DAY_SHAPE = `{"day": 1, "title": "", "theme": "", "activities": [{"time": "09:00 AM", "name": "exact venue name", "description": "1-2 sentences", "location": "area or street", "duration": "2 hours", "cost": "$10", "tips": "one short tip", "bookingRequired": false, "category": "culture"}]}`;

function detailsShape(departure: string) {
  return `"overview": "2-3 sentences",
"tripHighlights": [{"name": "an activity from the plan", "description": ""}],
"culturalTips": {"etiquette": [""], "customs": [""], "language": [""], "safety": [""]},
"destinations": [{"name": "", "description": "", "duration": 1, "bestTimeToVisit": "", "localCurrency": "", "languages": ""}],
"transport": {
  "gettingThere": {"flights": [{"from": "${departure}", "to": "", "airlines": [""], "options": [{"class": "Economy", "estimatedCost": "", "duration": "", "pros": [""], "cons": [""]}], "bookingTips": ""}]},
  "localTransport": [{"destination": "", "options": [{"type": "", "cost": "", "description": "", "apps": ""}]}]
},
"accommodation": {"recommendations": [{"destination": "", "options": [{"name": "", "type": "", "priceRange": "", "location": "", "highlights": [""], "rating": "", "pros": [""], "cons": [""], "bestFor": ""}], "bookingTips": ""}]},
"budget": {"total": "", "dailyAverage": "", "breakdown": {"accommodation": "", "food": "", "activities": "", "transport": "", "extras": ""}, "savingTips": [""], "splurgeRecommendations": [""]},`;
}

function buildPrompt(request: ItineraryRequest, plan: DayPlan[], days: DayPlan[], usedActivities: string[], withDetails: boolean) {
  const listDays = (list: DayPlan[]) => list.map(d => `Day ${d.day} (${d.date}): ${d.destination}`).join('\n');

  return `${request.tripBrief}

WHOLE TRIP:
${listDays(plan)}

PLAN ONLY THESE DAYS NOW:
${listDays(days)}
${usedActivities.length > 0 ? `\nALREADY PLANNED, DO NOT REPEAT: ${usedActivities.join('; ').slice(0, 2000)}\n` : ''}
RULES:
- Return exactly ${days.length} day object(s), numbered as above, each with ${request.activitiesPerDay} activities in time order.
- Each day stays in its listed city. Travel to the next city only on the first day listed there, and travel home only on day ${plan.length}.
- Never repeat a place.
- Include places to eat among the activities, and respect the dietary needs.
- Use real, specific venue names and keep nearby places together.
- Stay within the budget. Costs are estimates.
- Keep all text short.${withDetails ? '\n- Give 2-3 highlights, 1-2 tips per list, and 2 hotels and 2 local transport options per destination.\n- The budget covers the whole trip for all travelers, and its total must equal the sum of the breakdown.' : ''}

Return ONLY a JSON object in this shape:
{
${withDetails ? detailsShape(request.departureLocation || 'Departure city') : ''}
"days": [${DAY_SHAPE}]
}`;
}

function parseResponse(response: string | null, withDetails: boolean): any {
  const json = response ? extractJSONFromResponse(response) : null;
  const parsed = json ? JSON.parse(json) : null;

  if (!Array.isArray(parsed?.days) || !parsed.days.every((d: any) => Array.isArray(d?.activities) && d.activities.length > 0)) {
    throw new Error('AI response has no usable days');
  }
  if (withDetails && (!parsed.overview || !Array.isArray(parsed.destinations))) {
    throw new Error('AI response is missing the trip details');
  }
  return parsed;
}

export async function generateItineraryData(request: ItineraryRequest): Promise<any> {
  const plan = planDays(request.destinations, request.startDate, request.tripDuration);
  const days: any[] = [];
  let details: any = null;
  let failures = 0;

  // Keep asking for the days still missing until every day is filled in.
  while (days.length < plan.length) {
    const withDetails = details === null;
    const batchSize = withDetails ? DAYS_IN_FIRST_REQUEST : DAYS_PER_EXTRA_REQUEST;
    const batch = plan.slice(days.length, days.length + batchSize);
    const usedActivities = days.flatMap(d => d.activities.map((a: any) => a.name));

    try {
      const response = await createChatCompletion(
        [
          { role: 'system', content: 'You are an expert travel planner. You respond with only valid JSON.' },
          { role: 'user', content: buildPrompt(request, plan, batch, usedActivities, withDetails) },
        ],
        AI_MODELS.main,
        0.5,
        MAX_OUTPUT_TOKENS,
        true
      );
      const parsed = parseResponse(response, withDetails);
      const newDays = parsed.days.slice(0, batch.length);
      if (newDays.length === 0) throw new Error('AI returned no days');

      if (withDetails) {
        details = { ...parsed };
        delete details.days;
      }
      newDays.forEach((day: any, i: number) => days.push({ ...day, ...batch[i] }));
    } catch (error) {
      failures++;
      console.error(`Itinerary request failed (${failures}/${MAX_FAILURES}):`, error);
      if (failures >= MAX_FAILURES) throw error;
    }
  }

  // The UI looks up images and live data by the exact name the user entered.
  if (details.destinations.length === request.destinations.length) {
    details.destinations = details.destinations.map((d: any, i: number) => ({
      ...d,
      name: request.destinations[i].name,
      duration: request.destinations[i].duration,
    }));
  }

  return { ...details, itinerary: { days } };
}
