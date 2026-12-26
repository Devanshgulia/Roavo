import { NextRequest, NextResponse } from 'next/server';
import { extractJSONFromResponse } from '@/lib/utils/ai-response-filter';
import { AI_MODELS, createChatCompletion } from '@/lib/utils/ai-fallback';

export async function POST(request: NextRequest) {
  try {
    const { description } = await request.json();

    if (!description || typeof description !== 'string') {
      return NextResponse.json(
        { error: 'Trip description is required' },
        { status: 400 }
      );
    }

    const prompt = `Analyze this trip description and extract detailed preferences: "${description}"
                   
Return JSON in this format:
{
  "budget": "budget|moderate|premium",
  "travelStyle": "relaxed|balanced|active|adventurous|cultural|foodie",
  "interests": ["array", "of", "specific", "interests"],
  "accommodation": "budget|best|premium",
  "transportPreference": "budget|best|premium",
  "dietaryRestrictions": "none|vegetarian|vegan|halal|kosher|gluten-free|other",
  "groupType": "solo|couple|family|friends",
  "specialNeeds": "accessibility or other special requirements"
}`;

    const systemMessage = 'You are an expert travel analyst. Analyze trip descriptions to extract detailed travel preferences. Return ONLY valid JSON with no explanations, no reasoning, no thinking blocks.';

    const response = await createChatCompletion(
      [
        { role: 'system', content: systemMessage },
        { role: 'user', content: prompt }
      ],
      AI_MODELS.fast,
      0.3,
      500
    );

    if (!response) {
      return NextResponse.json(getDefaultPreferences());
    }

    const jsonString = extractJSONFromResponse(response);

    if (jsonString) {
      try {
        const parsed = JSON.parse(jsonString);
        return NextResponse.json(parsed);
      } catch (e) {
        console.error('Failed to parse trip analysis:', e);
        return NextResponse.json(getDefaultPreferences());
      }
    }

    return NextResponse.json(getDefaultPreferences());
  } catch (error) {
    console.error('Error analyzing trip description:', error);
    return NextResponse.json(getDefaultPreferences());
  }
}

function getDefaultPreferences() {
  return {
    budget: 'moderate',
    travelStyle: 'balanced',
    interests: ['sightseeing', 'local culture', 'food experiences'],
    accommodation: 'best',
    transportPreference: 'best',
    dietaryRestrictions: 'none',
    groupType: 'couple',
    specialNeeds: null
  };
}
