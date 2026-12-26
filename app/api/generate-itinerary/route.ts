/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unused-vars */


import { NextRequest, NextResponse } from 'next/server';
import { Destination, BookingLinks, StructuredItinerary, BookingLink } from '@/types/travel';
import { extractJSONFromResponse } from '@/lib/utils/ai-response-filter';
import { AI_MODELS, createChatCompletion } from '@/lib/utils/ai-fallback';
import { generateItineraryData } from '@/lib/itinerary/generate';


const FIRECRAWL_API_URL = process.env.FIRECRAWL_API_URL ?? 'https://api.firecrawl.dev/v2';
const FIRECRAWL_API_KEY = process.env.FIRECRAWL_API_KEY;

interface ScrapedAccommodationData {
  name: string;
  priceRange: string;
  rating: number;
  reviews: number;
  amenities: string[];
  location: string;
  availability: boolean;
}



interface ScrapedActivityData {
  name: string;
  type: string;
  price: string;
  duration: string;
  rating: number;
  reviews: number;
  description: string;
  bookingRequired: boolean;
}

interface ScrapedLocalData {
  currentEvents: Array<{
    name: string;
    date: string;
    description: string;
    cost: string;
  }>;
  weatherTips: string;
  localInsights: string[];
  transportUpdates: string[];
}

async function fetchSearch(query: string, limit = 3): Promise<Array<{ title: string; url: string; description: string }>> {
  try {
    const res = await fetch(`${FIRECRAWL_API_URL}/search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${FIRECRAWL_API_KEY}`
      },
      body: JSON.stringify({ query, limit })
    });
    const json = await res.json();
    if (!json.success) {
      console.error('Firecrawl search failed:', json);
      return [];
    }
    return ((json.data?.web ?? []) as Array<{ title: string; url: string; description?: string }>).map(item => ({
      title: item.title,
      url: item.url,
      description: (item.description ?? '').replace(/[#*\s]+/g, ' ').trim().slice(0, 200)
    }));
  } catch (error) {
    console.error('Error during Firecrawl search:', error);
    return [];
  }
}

async function scrapeUrlContent(url: string): Promise<string> {
  try {
    const res = await fetch(`${FIRECRAWL_API_URL}/scrape`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${FIRECRAWL_API_KEY}`
      },
      body: JSON.stringify({
        url,
        formats: ['markdown'],
        onlyMainContent: true,
        includeTags: ['p', 'h1', 'h2', 'h3', 'li', 'span'],
        excludeTags: ['nav', 'footer', 'aside', 'header']
      })
    });
    const json = await res.json();
    if (!json.success) {
      console.error('Firecrawl scrape failed for URL:', url, json);
      return '';
    }
    return json.data?.markdown || json.data?.content || '';
  } catch (error) {
    console.error('Error scraping URL:', url, error);
    return '';
  }
}

async function scrapeAccommodationData(destination: string, checkIn: string, checkOut: string, budget: string): Promise<ScrapedAccommodationData[]> {
  try {
    console.log(`Scraping accommodation data for ${destination}...`);

    const searchResults = await fetchSearch(
      `best hotels ${destination} ${budget} budget ${checkIn} to ${checkOut} prices reviews`,
      5
    );

    const accommodationData: ScrapedAccommodationData[] = [];

    for (const result of searchResults.slice(0, 1)) {
      const content = await scrapeUrlContent(result.url);
      if (content) {
        const extractedData = await extractAccommodationDataFromContent(content, destination, budget);
        if (extractedData.length > 0) {
          accommodationData.push(...extractedData);
        }
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    return accommodationData.slice(0, 5);
  } catch (error) {
    console.error('Error scraping accommodation data:', error);
    return [];
  }
}

async function extractAccommodationDataFromContent(content: string, destination: string, budget: string): Promise<ScrapedAccommodationData[]> {
  try {
    const prompt = `ROLE: You are a professional accommodation data analyst specializing in extracting precise, current hotel information for ${budget} budget travelers in ${destination}.

EXPERTISE: 
- Real-time accommodation pricing and availability
- Budget-appropriate accommodation matching
- Amenity identification and classification
- Location analysis and neighborhood assessment
- Review sentiment and rating analysis

TASK: Extract comprehensive accommodation data from the provided content, focusing on options that align with ${budget} budget level and current market conditions.

CONTENT TO ANALYZE:
${content.substring(0, 3000)}

EXTRACTION CRITERIA FOR ${destination}:
✓ Properties appropriate for ${budget} budget level
✓ Current pricing and availability status
✓ Accurate amenity lists and location details
✓ Real review counts and rating information
✓ Neighborhood context and accessibility

BUDGET ALIGNMENT FOR ${budget}:
- Budget: Focus on hostels, guesthouses, basic hotels ($20-80/night)
- Mid-range: 3-4 star hotels, boutique properties ($80-200/night)
- Premium/Luxury: 4-5 star hotels, luxury resorts ($200-500+/night)

OUTPUT FORMAT - Return ONLY this JSON array:
[{"name": "Actual property name from content", "priceRange": "Realistic price range for budget level", "rating": actual_rating_number, "reviews": actual_review_count, "amenities": ["Verified amenity list"], "location": "Specific neighborhood or area", "availability": true_or_false_based_on_content}]`;

    const systemMessage = "You are a professional accommodation data analyst with expertise in hospitality market intelligence, pricing analysis, and property assessment. You specialize in extracting accurate, current accommodation information that matches specific budget requirements and traveler needs. Your analysis considers location desirability, amenity value, pricing trends, and guest satisfaction metrics. You respond with ONLY valid JSON - no explanations, no reasoning, no thinking blocks.";

    const response = await createChatCompletion(
      [
        { role: "system", content: systemMessage },
        { role: "user", content: prompt }
      ],
      AI_MODELS.fast,
      0.1,
      1000
    ) || '';
    const jsonString = extractJSONFromResponse(response);
    if (jsonString) {
      try {
        const parsed = JSON.parse(jsonString);
        return Array.isArray(parsed) ? parsed.filter(a => a?.name && Array.isArray(a.amenities)) : [];
      } catch (parseError) {
        console.error('JSON parse error for accommodation data:', parseError, 'Raw response:', response.substring(0, 200));
        return [];
      }
    }
    return [];
  } catch (error) {
    console.error('Error extracting accommodation data:', error);
    return [];
  }
}





async function scrapeActivityData(destination: string, interests: string[], budget: string): Promise<ScrapedActivityData[]> {
  try {
    console.log(`Scraping activity data for ${destination}...`);

    const interestsQuery = interests.join(' ');
    const searchResults = await fetchSearch(
      `things to do ${destination} ${interestsQuery} activities ${budget} budget prices tickets`,
      3
    );

    const activityData: ScrapedActivityData[] = [];

    for (const result of searchResults.slice(0, 1)) {
      const content = await scrapeUrlContent(result.url);
      if (content) {
        const extractedData = await extractActivityDataFromContent(content, destination, interests, budget);
        if (extractedData.length > 0) {
          activityData.push(...extractedData);
        }
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    return activityData.slice(0, 5);
  } catch (error) {
    console.error('Error scraping activity data:', error);
    return [];
  }
}

async function extractActivityDataFromContent(content: string, destination: string, interests: string[], budget: string): Promise<ScrapedActivityData[]> {
  try {
    const prompt = `ROLE: You are a destination activity specialist and experience curator for ${destination}, with deep expertise in matching activities to traveler interests and budget constraints.

SPECIALIZATION:
- Activity pricing analysis and budget optimization for ${budget} travelers
- Interest-based experience matching for: ${interests.join(', ')}
- Duration planning and logistics coordination
- Booking requirement assessment and timing strategies
- Review analysis and quality assessment

MISSION: Extract and curate activity data from provided content, focusing on experiences that align with ${budget} budget level and specific interests: ${interests.join(', ')}.

CONTENT TO ANALYZE:
${content.substring(0, 3000)}

CURATION CRITERIA FOR ${destination}:
✓ Strong alignment with interests: ${interests.join(', ')}
✓ Appropriate for ${budget} budget level
✓ Realistic duration and timing information
✓ Accurate pricing and booking requirements
✓ Quality verification through ratings/reviews
✓ Authentic local experiences preferred

BUDGET ALIGNMENT FOR ${budget}:
- Budget: Free to low-cost activities ($0-30), local experiences, self-guided
- Mid-range: Standard attractions and experiences ($30-100), some guided tours
- Premium: High-end experiences ($100-300+), private tours, exclusive access
- Luxury: Ultra-premium experiences ($300+), VIP access, bespoke services

OUTPUT FORMAT - Return ONLY this JSON array:
[{"name": "Specific activity name from content", "type": "Accurate category/type", "price": "Realistic price for budget", "duration": "Actual duration stated", "rating": actual_rating_number, "reviews": actual_review_count, "description": "Compelling description highlighting unique aspects", "bookingRequired": true_or_false_based_on_content}]`;

    const systemMessage = "You are a professional activity and experience analyst with expertise in destination-specific attractions, pricing intelligence, and traveler preference matching. You specialize in extracting accurate activity information that aligns with specific interests and budget constraints. Your analysis considers activity quality, booking logistics, pricing accuracy, and authentic local experiences. You respond with ONLY valid JSON - no explanations, no reasoning, no thinking blocks.";

    const response = await createChatCompletion(
      [
        { role: "system", content: systemMessage },
        { role: "user", content: prompt }
      ],
      AI_MODELS.fast,
      0.1,
      1000
    ) || '';
    const jsonString = extractJSONFromResponse(response);
    if (jsonString) {
      try {
        const parsed = JSON.parse(jsonString);
        return Array.isArray(parsed) ? parsed.filter(a => a?.name && a.type) : [];
      } catch (parseError) {
        console.error('JSON parse error for activity data:', parseError, 'Raw response:', response.substring(0, 200));
        return [];
      }
    }
    return [];
  } catch (error) {
    console.error('Error extracting activity data:', error);
    return [];
  }
}

async function scrapeLocalInsights(destination: string, travelDates: string): Promise<ScrapedLocalData> {
  try {
    console.log(`Scraping local insights for ${destination}...`);

    const searchResults = await fetchSearch(
      `${destination} current events ${travelDates} local tips weather transport updates`,
      2
    );

    let combinedContent = '';
    for (const result of searchResults) {
      const content = await scrapeUrlContent(result.url);
      combinedContent += content + '\n\n';
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    return await extractLocalDataFromContent(combinedContent, destination, travelDates);
  } catch (error) {
    console.error('Error scraping local insights:', error);
    return {
      currentEvents: [],
      weatherTips: '',
      localInsights: [],
      transportUpdates: []
    };
  }
}

async function extractLocalDataFromContent(content: string, destination: string, travelDates: string): Promise<ScrapedLocalData> {
  try {
    const prompt = `ROLE: You are a local destination intelligence specialist for ${destination} with deep knowledge of current events, seasonal considerations, and practical travel logistics.

EXPERTISE AREAS:
- Current events and cultural happenings in ${destination}
- Weather patterns and seasonal travel considerations
- Local transportation systems and current updates
- Insider tips and authentic local knowledge
- Cultural customs and practical travel advice

MISSION: Extract comprehensive local intelligence from the provided content to help travelers navigate ${destination} during ${travelDates} with insider knowledge and current information.

CONTENT TO ANALYZE:
${content.substring(0, 4000)}

EXTRACTION PRIORITIES FOR ${destination} DURING ${travelDates}:
✓ Current events, festivals, and cultural happenings during travel dates
✓ Weather-specific advice and packing recommendations
✓ Transportation updates, strikes, or service changes
✓ Local customs, etiquette, and cultural considerations
✓ Safety updates and practical travel tips
✓ Seasonal considerations and timing advice

INTELLIGENCE CATEGORIES:
- Current Events: Festivals, exhibitions, concerts, local celebrations happening during travel dates
- Weather Tips: Seasonal clothing advice, weather patterns, what to pack
- Local Insights: Cultural tips, customs, local secrets, neighborhood advice
- Transport Updates: Service changes, strikes, new routes, payment methods

OUTPUT FORMAT - Return ONLY this JSON structure:
{
  "currentEvents": [{"name": "Specific event name", "date": "YYYY-MM-DD", "description": "Detailed event description with cultural significance", "cost": "Realistic cost or 'Free'"}],
  "weatherTips": "Comprehensive weather advice and packing recommendations for the season",
  "localInsights": ["Specific cultural tip or local secret", "Practical advice for authentic experiences"],
  "transportUpdates": ["Current transport information", "Payment methods and practical tips"]
}`;

    const systemMessage = "You are a local destination intelligence specialist with comprehensive knowledge of cultural events, seasonal travel patterns, transportation systems, and authentic local experiences. You excel at extracting current, actionable travel intelligence that helps visitors navigate destinations like locals. Your expertise covers cultural customs, practical logistics, safety considerations, and insider knowledge. You respond with ONLY valid JSON - no explanations, no reasoning, no thinking blocks.";

    const response = await createChatCompletion(
      [
        { role: "system", content: systemMessage },
        { role: "user", content: prompt }
      ],
      AI_MODELS.fast,
      0.1,
      1500
    ) || '';
    const jsonString = extractJSONFromResponse(response);
    if (jsonString) {
      try {
        const parsed = JSON.parse(jsonString);
        return parsed && typeof parsed === 'object' ? parsed : {
          currentEvents: [],
          weatherTips: '',
          localInsights: [],
          transportUpdates: []
        };
      } catch (parseError) {
        console.error('JSON parse error for local data:', parseError, 'Raw response:', response.substring(0, 200));
        return {
          currentEvents: [],
          weatherTips: '',
          localInsights: [],
          transportUpdates: []
        };
      }
    }

    return {
      currentEvents: [],
      weatherTips: '',
      localInsights: [],
      transportUpdates: []
    };
  } catch (error) {
    console.error('Error extracting local data:', error);
    return {
      currentEvents: [],
      weatherTips: '',
      localInsights: [],
      transportUpdates: []
    };
  }
}

async function researchBookingLinks(query: string, limit = 5): Promise<BookingLink[]> {
  const results = await fetchSearch(query, limit);
  return results.map(r => ({
    platform: r.title,
    url: r.url,
    description: r.description,
    features: []
  }));
}

async function fetchUniqueActivities(baseUrl: string, destination: string, interests: string[], travelStyle: string): Promise<any[]> {
  try {
    const response = await fetch(`${baseUrl}/api/discover-activities`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        destination,
        interests,
        travelStyle,
      }),
    });

    if (!response.ok) {
      throw new Error(`API returned status ${response.status}`);
    }

    const result = await response.json();
    return result.activities || [];
  } catch (error) {
    console.error('Error fetching unique activities:', error);
    return [];
  }
}

async function fetchWeatherData(baseUrl: string, destination: string): Promise<any> {
  try {
    const response = await fetch(`${baseUrl}/api/weather`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        destination,
      }),
    });

    if (!response.ok) {
      throw new Error(`Weather API returned status ${response.status}`);
    }

    return response.json();
  } catch (error) {
    console.error('Error fetching weather data:', error);
    return null;
  }
}

async function fetchPlacesData(baseUrl: string, destination: string, interests: string[] = []): Promise<any> {
  try {
    const response = await fetch(`${baseUrl}/api/places`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        destination,
        interests,
      }),
    });

    if (!response.ok) {
      throw new Error(`Places API returned status ${response.status}`);
    }

    return response.json();
  } catch (error) {
    console.error('Error fetching places data:', error);
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    const data = await request.json();
    // Server-side fetch needs a full URL, not just "/api/..."
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin;


    const validateDate = (dateString: string) => {
      if (!dateString) return false;
      const date = new Date(dateString);
      return !isNaN(date.getTime());
    };


    const hasValidDates = validateDate(data.startDate) && validateDate(data.endDate);
    if (!hasValidDates) {
      return NextResponse.json({ error: 'Invalid date format provided. Please use YYYY-MM-DD format.' }, { status: 400 });
    }


    const {
      destinations,
      startDate,
      endDate,
      travelers,
      budget,
      maxBudget,
      travelStyle,
      interests,
      additionalNotes,
      departureLocation,
      accommodation,
      transportPreference,
      dietaryRestrictions,
      accessibility,
      wantsHotelRecommendations = true,
      wantsFlightBooking = true,
      wantsLocalExperiences = true,
      comprehensiveData
    } = data;

    const scrapedData = {
      accommodations: new Map<string, ScrapedAccommodationData[]>(),
      activities: new Map<string, ScrapedActivityData[]>(),
      localInsights: new Map<string, ScrapedLocalData>(),
      uniqueActivities: new Map<string, any[]>(),
      weatherData: new Map<string, any>(),
      placesData: new Map<string, any>()
    };


    if (comprehensiveData && Array.isArray(comprehensiveData)) {
      console.log('🚀 Using pre-gathered comprehensive data from enhanced quick mode...');


      comprehensiveData.forEach((destData: any) => {
        const destName = destData.destination;


        scrapedData.weatherData.set(destName, destData.weatherData);
        scrapedData.placesData.set(destName, destData.placesData);
        scrapedData.uniqueActivities.set(destName, destData.uniqueActivities || []);


        const aiInsights = destData.aiSuggestions;
        scrapedData.localInsights.set(destName, {
          currentEvents: aiInsights?.localEvents || [],
          weatherTips: destData.weatherData?.travelTips?.[0] || aiInsights?.seasonalAdvice?.[0] || '',
          localInsights: [
            ...(aiInsights?.hiddenGems || []),
            ...(aiInsights?.culturalTips || []),
            ...(aiInsights?.transportTips || [])
          ],
          transportUpdates: aiInsights?.transportTips || []
        });


        scrapedData.accommodations.set(destName, []);
        scrapedData.activities.set(destName, []);
      });


    }


    if (!comprehensiveData || !Array.isArray(comprehensiveData)) {
      const scrapingPromises = destinations.map(async (dest: Destination) => {
        const destName = dest.name;
        console.log(`Scraping data for ${destName}...`);

        try {
          const uniqueActivitiesPromise = fetchUniqueActivities(
            baseUrl,
            destName,
            interests || [],
            travelStyle || 'balanced'
          );

          const weatherPromise = fetchWeatherData(baseUrl, destName);

          const placesPromise = fetchPlacesData(baseUrl, destName, interests || []);

          const [accommodationData, activityData, localData, uniqueActivities, weatherData, placesData] = await Promise.all([
            scrapeAccommodationData(destName, startDate, endDate, budget),
            scrapeActivityData(destName, interests, budget),
            scrapeLocalInsights(destName, `${startDate} to ${endDate}`),
            uniqueActivitiesPromise,
            weatherPromise,
            placesPromise
          ]);

          scrapedData.accommodations.set(destName, accommodationData);
          scrapedData.activities.set(destName, activityData);
          scrapedData.localInsights.set(destName, localData);
          scrapedData.uniqueActivities.set(destName, uniqueActivities);
          scrapedData.weatherData.set(destName, weatherData);
          scrapedData.placesData.set(destName, placesData);

          console.log(`Completed data collection for ${destName}. Found ${uniqueActivities.length} unique activities, weather: ${weatherData ? 'available' : 'unavailable'}, places: ${placesData?.places?.length || 0} found.`);
        } catch (error) {
          console.error(`Error collecting data for ${destName}:`, error);
          scrapedData.accommodations.set(destName, []);
          scrapedData.activities.set(destName, []);
          scrapedData.uniqueActivities.set(destName, []);
          scrapedData.weatherData.set(destName, null);
          scrapedData.placesData.set(destName, null);
          scrapedData.localInsights.set(destName, {
            currentEvents: [],
            weatherTips: '',
            localInsights: [],
            transportUpdates: []
          });
        }
      });

      await Promise.all(scrapingPromises);
    }

    // Live data for the prompt, kept short to fit Groq's token limit.
    const contextLimit = Math.floor(4000 / Math.max(1, destinations?.length || 1));
    const liveData = (destinations || []).map((dest: Destination) => {
      const weather = scrapedData.weatherData.get(dest.name);
      const places = scrapedData.placesData.get(dest.name)?.places || [];
      const hotels = scrapedData.accommodations.get(dest.name) || [];
      const activities = scrapedData.activities.get(dest.name) || [];
      const uniqueActivities = scrapedData.uniqueActivities.get(dest.name) || [];
      const local = scrapedData.localInsights.get(dest.name);

      return [
        `${dest.name}:`,
        weather && `Weather now (may differ on the travel dates): ${weather.current.temperature}°C, ${weather.current.description}`,
        hotels.length > 0 && `Hotels: ${hotels.slice(0, 3).map(h => `${h.name} (${h.priceRange})`).join('; ')}`,
        places.length > 0 && `Places: ${places.slice(0, 8).map((p: any) => p.name).join('; ')}`,
        activities.length > 0 && `Activities: ${activities.map(a => `${a.name} (${a.price})`).join('; ')}`,
        uniqueActivities.length > 0 && `Unique activities: ${uniqueActivities.slice(0, 8).map(a => `${a.name} (${a.cost || 'cost varies'})`).join('; ')}`,
        local?.currentEvents?.length && `Events: ${local.currentEvents.slice(0, 3).map(e => `${e.name} (${e.date})`).join('; ')}`,
        local?.localInsights?.length && `Local tips: ${local.localInsights.slice(0, 4).join('; ')}`
      ].filter(Boolean).join('\n').slice(0, contextLimit);
    }).join('\n\n');

    const enhanceItineraryWithScrapedData = (itineraryData: any, budgetParams: any, tripDays: number) => {
      if (!itineraryData || typeof itineraryData !== 'object') {
        return itineraryData;
      }

      if (itineraryData.accommodation?.recommendations) {
        itineraryData.accommodation.recommendations = itineraryData.accommodation.recommendations.map((rec: any) => {
          const scrapedAccommodations = scrapedData.accommodations.get(rec.destination) || [];

          if (scrapedAccommodations.length > 0) {
            rec.realTimeOptions = scrapedAccommodations.map(acc => ({
              name: acc.name,
              type: "Real-time data",
              priceRange: acc.priceRange,
              location: acc.location,
              highlights: acc.amenities,
              rating: `${acc.rating}/5 (${acc.reviews} reviews)`,
              pros: acc.amenities.slice(0, 3),
              cons: acc.rating < 4 ? ["Lower rating than premium options"] : ["Premium pricing"],
              bestFor: acc.rating >= 4.5 ? "Luxury travelers" : acc.rating >= 4 ? "Comfort seekers" : "Budget travelers",
              availability: acc.availability ? "Available for your dates" : "Limited availability",
              scrapedData: true
            }));
          }

          return rec;
        });
      }

      if (itineraryData.destinations) {
        itineraryData.destinations = itineraryData.destinations.map((dest: any) => {
          const scrapedActivities = scrapedData.activities.get(dest.name) || [];

          if (scrapedActivities.length > 0) {
            dest.realTimeActivities = scrapedActivities.map(act => ({
              name: act.name,
              description: act.description,
              duration: act.duration,
              cost: act.price,
              category: act.type.toLowerCase(),
              bookingRequired: act.bookingRequired,
              tips: `Rated ${act.rating}/5 by ${act.reviews} visitors`,
              rating: `${act.rating}/5`,
              reviews: act.reviews,
              scrapedData: true
            }));
          }

          return dest;
        });
      }

      if (itineraryData.itinerary?.days) {
        itineraryData.itinerary.days = itineraryData.itinerary.days.map((day: any) => {
          const destLocalData = scrapedData.localInsights.get(day.destination);
          const destActivities = scrapedData.activities.get(day.destination) || [];

          if (destLocalData?.currentEvents && destLocalData.currentEvents.length > 0) {
            const eventForDay = destLocalData.currentEvents.find(event =>
              event.date === day.date || new Date(event.date).toDateString() === new Date(day.date).toDateString()
            );

            if (eventForDay) {
              day.activities.push({
                time: "06:00 PM",
                name: eventForDay.name,
                description: `Current local event: ${eventForDay.description}`,
                location: day.destination,
                duration: "2-3 hours",
                cost: eventForDay.cost,
                tips: "This is a current local event happening during your visit - don't miss it!",
                bookingRequired: eventForDay.cost !== "Free",
                category: "current-event",
                scrapedData: true
              });
            }
          }

          if (destActivities.length > 0) {
            day.activities = day.activities.map((activity: any) => {
              const matchingActivity = destActivities.find(scraped =>
                scraped.name.toLowerCase().includes(activity.name.toLowerCase()) ||
                activity.name.toLowerCase().includes(scraped.name.toLowerCase())
              );

              if (matchingActivity?.rating && matchingActivity.reviews) {
                activity.cost = matchingActivity.price || activity.cost;
                activity.tips = `${activity.tips} | Real rating: ${matchingActivity.rating}/5 (${matchingActivity.reviews} reviews)`;
                activity.realRating = `${matchingActivity.rating}/5`;
                activity.scrapedData = true;
              }

              return activity;
            });
          }

          if (destLocalData?.localInsights && destLocalData.localInsights.length > 0) {
            day.localTips = destLocalData.localInsights.slice(0, 2);
          }

          return day;
        });
      }

      if (itineraryData.destinations) {
        itineraryData.destinations = itineraryData.destinations.map((dest: any) => {
          const weatherData = scrapedData.weatherData.get(dest.name);
          if (weatherData) {
            dest.currentWeather = {
              temperature: weatherData.current.temperature,
              description: weatherData.current.description,
              humidity: weatherData.current.humidity,
              windSpeed: weatherData.current.windSpeed
            };
            dest.forecast = weatherData.forecast;
            dest.weatherPackingTips = weatherData.packingRecommendations;
            dest.weatherTravelTips = weatherData.travelTips;
          }
          return dest;
        });
      }

      if (itineraryData.destinations) {
        itineraryData.destinations = itineraryData.destinations.map((dest: any) => {
          const placesData = scrapedData.placesData.get(dest.name);
          if (placesData?.places) {
            dest.verifiedPlaces = {
              attractions: placesData.categories.attractions.slice(0, 10),
              dining: placesData.categories.dining.slice(0, 8),
              shopping: placesData.categories.shopping.slice(0, 5),
              entertainment: placesData.categories.entertainment.slice(0, 5),
              outdoor: placesData.categories.outdoor.slice(0, 5)
            };
          }
          return dest;
        });
      }

      itineraryData.realTimeInsights = destinations.map((dest: Destination) => {
        const localData = scrapedData.localInsights.get(dest.name);
        const weatherData = scrapedData.weatherData.get(dest.name);
        const placesData = scrapedData.placesData.get(dest.name);

        return {
          destination: dest.name,
          weatherTips: localData?.weatherTips || '',
          currentEvents: localData?.currentEvents || [],
          localTips: localData?.localInsights || [],
          transportUpdates: localData?.transportUpdates || [],
          currentWeather: weatherData ? {
            temperature: weatherData.current.temperature,
            description: weatherData.current.description,
            forecast: weatherData.forecast.slice(0, 3)
          } : null,
          topPlaces: placesData ? {
            attractions: placesData.categories.attractions.slice(0, 3),
            dining: placesData.categories.dining.slice(0, 3)
          } : null,
          scrapedAt: new Date().toISOString()
        };
      });

      // ENFORCE FALLBACK SCHEMA FOR LLM OMISSIONS
      if (!itineraryData.budget || !itineraryData.budget.total || itineraryData.budget.total === "Calculated based on preferences") {
        const { budgetLevel, dailyBudget, accommodationType, foodType, activityType, transportType } = budgetParams;

        const dailyAvgMatch = dailyBudget.match(/\\d+/g);
        const minDaily = dailyAvgMatch ? parseInt(dailyAvgMatch[0]) : 150;
        const expectedTotal = minDaily * tripDays;

        itineraryData.budget = {
          total: "~$" + expectedTotal + "-$" + (expectedTotal * 1.5),
          dailyAverage: dailyBudget,
          savingTips: [
            "Book activities in advance to secure better rates",
            "Use local transport when possible instead of taxis",
            "Explore local markets for authentic and cheaper dining options",
            budgetParams.tips || "Pace your spending throughout the trip"
          ],
          splurgeRecommendations: [
            "A unique guided cultural experience",
            "One premium dining experience",
            "Central accommodation for better convenience"
          ]
        };

        itineraryData.budget.breakdown = {
          accommodation: "~40% (" + accommodationType + ")",
          food: "~30% (" + foodType + ")",
          activities: "~20% (" + activityType + ")",
          transport: "~10% (" + transportType + ")",
          extras: "Variable based on shopping"
        };
      }

      if (!itineraryData.budget.savingTips) itineraryData.budget.savingTips = [];

      itineraryData.transport = itineraryData.transport || {
        gettingThere: { flights: [] },
        localTransport: []
      };

      itineraryData.accommodation = itineraryData.accommodation || {
        recommendations: []
      };

      return itineraryData;
    };


    const start = new Date(startDate);
    const end = new Date(endDate);
    const tripDuration = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1; // both dates count

    if (tripDuration < 1) {
      return NextResponse.json(
        { error: "Trip duration must be at least 1 day" },
        { status: 400 }
      );
    }

    if (!destinations || destinations.length === 0) {
      return NextResponse.json(
        { error: "At least one destination is required" },
        { status: 400 }
      );
    }


    const getTravelStyleActivities = (style: string) => {
      switch (style) {
        case 'relaxed':
          return {
            activitiesPerDay: 2,
            pace: 'leisurely',
            focus: 'relaxation and gentle sightseeing',
            preferredTypes: ['wellness', 'nature', 'culture', 'dining']
          };
        case 'balanced':
          return {
            activitiesPerDay: 3,
            pace: 'moderate',
            focus: 'mix of sightseeing and relaxation',
            preferredTypes: ['sightseeing', 'culture', 'dining', 'nature']
          };
        case 'active':
          return {
            activitiesPerDay: 4,
            pace: 'energetic',
            focus: 'packed with diverse experiences',
            preferredTypes: ['sightseeing', 'adventure', 'culture', 'nature', 'shopping']
          };
        case 'adventurous':
          return {
            activitiesPerDay: 5,
            pace: 'high-energy',
            focus: 'thrilling and unique experiences',
            preferredTypes: ['adventure', 'nature', 'sports', 'unique', 'exploration']
          };
        case 'cultural':
          return {
            activitiesPerDay: 4,
            pace: 'immersive',
            focus: 'deep cultural exploration',
            preferredTypes: ['culture', 'history', 'museums', 'heritage', 'art']
          };
        case 'foodie':
          return {
            activitiesPerDay: 4,
            pace: 'culinary-focused',
            focus: 'gastronomic adventures',
            preferredTypes: ['dining', 'markets', 'cooking', 'culture', 'local']
          };
        default:
          return {
            activitiesPerDay: 3,
            pace: 'moderate',
            focus: 'balanced exploration',
            preferredTypes: ['sightseeing', 'culture', 'dining']
          };
      }
    };

    const getBudgetGuidance = (budgetType: string, maxBudget?: number) => {
      switch (budgetType) {
        case 'cheapest':
          return {
            dailyBudget: '$20-50',
            accommodationType: 'Hostels, budget guesthouses, shared accommodations',
            foodType: 'Street food, local markets, self-catering',
            transportType: 'Walking, public transport, budget airlines',
            activityType: 'Free attractions, walking tours, public spaces',
            tips: 'Focus on free activities, cook your own meals, use public transport'
          };
        case 'budget':
          return {
            dailyBudget: '$50-100',
            accommodationType: 'Budget hotels, clean hostels, B&Bs',
            foodType: 'Local restaurants, food courts, occasional mid-range dining',
            transportType: 'Public transport, budget flights, occasional taxi',
            activityType: 'Mix of free and paid attractions, group tours',
            tips: 'Book in advance for better rates, eat where locals eat'
          };
        case 'moderate':
          return {
            dailyBudget: '$150-300',
            accommodationType: '3-4 star hotels, boutique properties',
            foodType: 'Good restaurants, some fine dining experiences',
            transportType: 'Mix of public and private transport, standard flights',
            activityType: 'Paid attractions, guided tours, some premium experiences',
            tips: 'Balance comfort with value, book popular restaurants in advance'
          };
        case 'premium': // the name quick mode uses
        case 'luxury':
          return {
            dailyBudget: '$500+',
            accommodationType: '5-star hotels, luxury resorts, premium suites',
            foodType: 'Fine dining, Michelin-starred restaurants, exclusive culinary experiences',
            transportType: 'Business class flights, private transfers, premium transport',
            activityType: 'VIP experiences, private tours, exclusive access',
            tips: 'Book premium experiences well in advance, consider concierge services'
          };
        case 'anything':
          return {
            dailyBudget: 'Unlimited',
            accommodationType: 'Ultra-luxury hotels, private villas, presidential suites',
            foodType: 'World-class dining, private chefs, exclusive culinary experiences',
            transportType: 'First class/private jets, luxury car services, helicopters',
            activityType: 'Once-in-a-lifetime experiences, private access, bespoke adventures',
            tips: 'Sky is the limit - focus on unique, exclusive, and unforgettable experiences'
          };
        case 'custom':
          const daily = maxBudget ? Math.round(maxBudget / tripDuration) : 200;
          return {
            dailyBudget: `$${daily}`,
            accommodationType: daily < 100 ? 'Budget to mid-range hotels' : daily < 300 ? '3-4 star hotels' : '4-5 star luxury hotels',
            foodType: daily < 100 ? 'Local and budget dining' : daily < 300 ? 'Good restaurants with some fine dining' : 'Premium dining experiences',
            transportType: daily < 100 ? 'Public transport and budget options' : daily < 300 ? 'Mix of transport options' : 'Premium transport options',
            activityType: daily < 100 ? 'Free and low-cost activities' : daily < 300 ? 'Mix of activities and experiences' : 'Premium experiences and activities',
            tips: `Optimize for your $${maxBudget} total budget over ${tripDuration} days`
          };
        default:
          return {
            dailyBudget: '$150-300',
            accommodationType: '3-4 star hotels',
            foodType: 'Good restaurants',
            transportType: 'Standard transport options',
            activityType: 'Standard attractions and activities',
            tips: 'Balance comfort with value'
          };
      }
    };

    const budgetGuidance = getBudgetGuidance(budget, maxBudget);


    const styleGuide = getTravelStyleActivities(travelStyle);


    const accommodationGuidance = accommodation === 'best' ?
      'Find the optimal accommodation type based on destination, budget, and travel style' :
      accommodation === 'unique' ? 'Prioritize boutique hotels, B&Bs, and distinctive local properties' :
        accommodation === 'budget' ? 'Focus on hostels, guesthouses, and budget-friendly options' :
          'Standard hotel accommodations';

    const transportGuidance = transportPreference === 'best' ?
      'Recommend optimal transport based on routes, time, cost, and experience' :
      transportPreference === 'fast' ? 'Prioritize speed and convenience, prefer flights and express services' :
        transportPreference === 'scenic' ? 'Choose routes with beautiful views, prefer trains and coastal drives' :
          transportPreference === 'budget' ? 'Select most affordable options like buses and budget airlines' :
            transportPreference === 'flexible' ? 'Include car rentals and self-drive options for maximum freedom' :
              'Standard transport options';

    const tripBrief = `TRIP:
- From: ${departureLocation || 'Not specified'}
- Destinations: ${destinations.map((d: Destination) => `${d.name} (${d.duration} days)`).join(', ')}
- Dates: ${startDate} to ${endDate}
- Travelers: ${travelers}
- Style: ${travelStyle} (${styleGuide.pace} pace, ${styleGuide.focus})
- Interests: ${interests?.length > 0 ? interests.join(', ') : 'general highlights'}
- Budget: ${budgetGuidance.dailyBudget} per day${maxBudget ? `, at most $${maxBudget} in total` : ''}
- Stay: ${budgetGuidance.accommodationType}. ${accommodationGuidance}
- Transport: ${budgetGuidance.transportType}. ${transportGuidance}
- Dietary needs: ${dietaryRestrictions || 'none'}
- Accessibility needs: ${accessibility || 'none'}
${additionalNotes ? `- Notes: ${additionalNotes.trim().slice(0, 1000)}` : ''}

LIVE DATA (prefer these where they fit):
${liveData}`;

    let itineraryData;
    try {
      itineraryData = await generateItineraryData({
        tripBrief,
        destinations,
        startDate,
        tripDuration,
        activitiesPerDay: styleGuide.activitiesPerDay,
        departureLocation
      });
    } catch (error) {
      console.error('Itinerary generation failed:', error);
      const rateLimited = (error as { status?: number })?.status === 429;
      return NextResponse.json(
        {
          error: rateLimited
            ? 'The AI service is busy right now. Please wait a minute and try again.'
            : 'The AI service could not create your itinerary. Please try again.'
        },
        { status: rateLimited ? 429 : 502 }
      );
    }

    const bookingLinks: BookingLinks = {};
    const primaryDest = destinations[0]?.name || '';

    const generateFallbackLinks = (dest: string, type: string): BookingLink[] => {
      const encodedDest = encodeURIComponent(dest);
      if (type === 'hotels') {
        return [
          { platform: "Booking.com", url: `https://www.booking.com/searchresults.html?ss=${encodedDest}`, description: `Find the best hotels in ${dest}`, features: ["Wide variety", "Reviews"] },
          { platform: "Expedia", url: `https://www.expedia.com/Hotel-Search?destination=${encodedDest}`, description: `Compare hotel prices in ${dest}`, features: ["Rewards program"] }
        ];
      } else if (type === 'flights') {
        return [
          { platform: "Skyscanner", url: `https://www.skyscanner.com/transport/flights/`, description: `Compare flights to ${dest}`, features: ["Price alerts", "Flexible dates"] },
          { platform: "Google Flights", url: `https://www.google.com/flights?q=flights+to+${encodedDest}`, description: `Find flights to ${dest}`, features: ["Price tracking"] }
        ];
      } else if (type === 'cars') {
        return [
          { platform: "Rentalcars.com", url: `https://www.rentalcars.com/search-results.html?dropCity=${encodedDest}`, description: `Car rentals in ${dest}`, features: ["Compare brands"] }
        ];
      } else if (type === 'activities') {
        return [
          { platform: "GetYourGuide", url: `https://www.getyourguide.com/s?q=${encodedDest}`, description: `Tours and activities in ${dest}`, features: ["Easy cancellation"] },
          { platform: "Viator", url: `https://www.viator.com/searchResults/all?text=${encodedDest}`, description: `Experiences in ${dest}`, features: ["Wide variety"] }
        ];
      }
      return [];
    };

    if (wantsHotelRecommendations && primaryDest) {
      bookingLinks.hotels = await researchBookingLinks(
        `best hotel booking links for ${primaryDest} from ${startDate} to ${endDate} for ${travelers} guests with ${budget} budget`
      );
      if (!bookingLinks.hotels || bookingLinks.hotels.length === 0) bookingLinks.hotels = generateFallbackLinks(primaryDest, 'hotels');
    }
    if (wantsFlightBooking && departureLocation && primaryDest) {
      bookingLinks.flights = await researchBookingLinks(
        `best flight booking links from ${departureLocation} to ${primaryDest} departing ${startDate} returning ${endDate} for ${travelers} passengers`
      );
      if (!bookingLinks.flights || bookingLinks.flights.length === 0) bookingLinks.flights = generateFallbackLinks(primaryDest, 'flights');
    }
    if (primaryDest) {
      bookingLinks.cars = await researchBookingLinks(
        `best car rental booking links in ${primaryDest} from ${startDate} to ${endDate}`
      );
      if (!bookingLinks.cars || bookingLinks.cars.length === 0) bookingLinks.cars = generateFallbackLinks(primaryDest, 'cars');
    }
    if (wantsLocalExperiences && primaryDest) {
      bookingLinks.activities = await researchBookingLinks(
        `best activity booking links in ${primaryDest} between ${startDate} and ${endDate} within ${budget} budget`);
      if (!bookingLinks.activities || bookingLinks.activities.length === 0) bookingLinks.activities = generateFallbackLinks(primaryDest, 'activities');
    }

    if (typeof itineraryData === 'object' && itineraryData !== null) {
      itineraryData = enhanceItineraryWithScrapedData(itineraryData as StructuredItinerary, budgetGuidance, tripDuration);
      itineraryData.bookingLinks = bookingLinks;


      if (wantsHotelRecommendations && itineraryData?.bookingLinks?.accommodations) {
        itineraryData.bookingLinks.accommodations = itineraryData.bookingLinks.accommodations.map((d: any) => {
          const { location, checkIn, checkOut } = d;
          return {
            ...d,
            url: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(location)}&checkin=${checkIn}&checkout=${checkOut}&group_adults=${travelers}`
          };
        });
      }
    }

    return NextResponse.json(itineraryData);
  } catch (error) {
    console.error('Error generating itinerary:', error);
    return NextResponse.json(
      { error: "Failed to generate itinerary. Please try again." },
      { status: 500 }
    );
  }
} 