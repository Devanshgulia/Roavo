'use client';

import { useState, useEffect } from 'react';
import {
  AlertCircle, ArrowLeft, ArrowRight, BedDouble, Building2, Bus, CarFront, Check, ChevronDown, ChevronUp, Coins, CreditCard,
  Footprints, Gauge, Gem, Heart, Home, Landmark, Leaf, Loader2, LucideIcon, MapPin, Mountain, NotebookPen, Plane, Plus, Scale,
  SlidersHorizontal, Sparkles, Calendar, Ticket, TrainFront, Utensils, Wallet, X
} from 'lucide-react';
import { Chip, LoadingPanel, OptionCard, SectionHeading, StepTracker, ToggleRow } from '@/components/planner/PlannerUI';
import ItineraryDisplay from '@/components/ItineraryDisplay';
import TravelAssistantChat from '@/components/TravelAssistantChat';
import { Destination, TravelFormData, StructuredItinerary } from '@/types/travel';
import { useSearchParams } from 'next/navigation';
import React, { Suspense } from 'react';

interface Option {
  value: string;
  label: string;
  icon: LucideIcon;
  description: string;
}

const STEP_HEADINGS: Record<number, { title: string; subtitle: string }> = {
  0: { title: 'Plan a trip', subtitle: 'Describe it in your own words, or fill in the details yourself.' },
  0.5: { title: 'Where do you want to go?', subtitle: 'Pick one or more places, then add your dates.' },
  1: { title: 'Where are you going?', subtitle: 'Add one city or several, and how long you want in each.' },
  2: { title: 'When, and how much?', subtitle: 'Set your dates, budget and pace.' },
  3: { title: 'What do you enjoy?', subtitle: 'Your interests shape what goes into each day.' }
};

const TRAVELER_COUNTS = Array.from({ length: 10 }, (_, i) => i + 1);

const TRAVEL_STYLES: Option[] = [
  { value: 'relaxed', label: 'Relaxed', icon: Leaf, description: 'Slow-paced with time to unwind' },
  { value: 'balanced', label: 'Balanced', icon: Scale, description: 'Perfect blend of adventure and relaxation' },
  { value: 'active', label: 'Active', icon: Footprints, description: 'Action-packed days with lots to see' },
  { value: 'adventurous', label: 'Adventurous', icon: Mountain, description: 'Extreme sports and unique experiences' },
  { value: 'cultural', label: 'Cultural', icon: Landmark, description: 'Museums, heritage sites, and local traditions' },
  { value: 'foodie', label: 'Foodie', icon: Utensils, description: 'Food tours, cooking classes, and fine dining' }
];

const BUDGET_OPTIONS: Option[] = [
  { value: 'budget', label: 'Low', icon: Coins, description: 'Affordable accommodations, local dining, public transport' },
  { value: 'moderate', label: 'Moderate', icon: CreditCard, description: 'Mid-range hotels, good dining options, flexible transport' },
  { value: 'luxury', label: 'Luxury', icon: Gem, description: 'Premium hotels, fine dining, private experiences' },
  { value: 'custom', label: 'Custom', icon: SlidersHorizontal, description: 'Set your own spending limit' }
];

const ACCOMMODATION_TYPES: Option[] = [
  { value: 'best', label: 'Best match', icon: Sparkles, description: 'We will find the perfect accommodation for your style and budget' },
  { value: 'hotel', label: 'Hotels', icon: Building2, description: 'Traditional hotels with amenities' },
  { value: 'unique', label: 'Unique Stays', icon: Home, description: 'Boutique hotels, B&Bs, and local properties' },
  { value: 'budget', label: 'Budget-Friendly', icon: Coins, description: 'Hostels, guesthouses, and affordable options' }
];

const TRANSPORT_OPTIONS: Option[] = [
  { value: 'best', label: 'Best match', icon: Sparkles, description: 'We will recommend the optimal transport for your route' },
  { value: 'fast', label: 'Fastest Routes', icon: Plane, description: 'Prioritize speed and convenience' },
  { value: 'scenic', label: 'Scenic Routes', icon: TrainFront, description: 'Enjoy the journey with beautiful views' },
  { value: 'budget', label: 'Budget-Friendly', icon: Bus, description: 'Most affordable transport options' },
  { value: 'flexible', label: 'Maximum Flexibility', icon: CarFront, description: 'Freedom to explore at your own pace' }
];

const DIETARY_OPTIONS = [
  { value: 'none', label: 'No restrictions' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'pescatarian', label: 'Pescatarian' },
  { value: 'glutenFree', label: 'Gluten Free' },
  { value: 'dairyFree', label: 'Dairy Free' },
  { value: 'nutFree', label: 'Nut Free' },
  { value: 'halal', label: 'Halal' },
  { value: 'kosher', label: 'Kosher' },
  { value: 'other', label: 'Other (specify in notes)' }
];

const ACCESSIBILITY_OPTIONS = [
  { value: 'none', label: 'No specific needs' },
  { value: 'wheelchair', label: 'Wheelchair accessible' },
  { value: 'limitedMobility', label: 'Limited mobility' },
  { value: 'visualImpairment', label: 'Visual impairment' },
  { value: 'hearingImpairment', label: 'Hearing impairment' },
  { value: 'other', label: 'Other (specify in notes)' }
];

const PREDEFINED_INTERESTS = [
  'Beaches', 'Adventure', 'Food', 'Culture', 'Shopping',
  'Photography', 'Nightlife', 'Nature', 'Relaxation',
  'Hiking', 'Museums', 'Local Experiences'
];


interface WeatherForecast {
  date: string;
  temperature: { min: number; max: number };
  description: string;
}

interface PlaceData {
  name: string;
  rating?: number;
  category?: string;
}

interface ActivityData {
  name: string;
  duration?: string;
}

function PlannerPageClient() {
  'use client';

  const searchParams = useSearchParams();
  const destinationParam = searchParams.get('destination');

  const [step, setStep] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [itinerary, setItinerary] = useState<StructuredItinerary | string | null>(null);
  const [isStructured, setIsStructured] = useState(false);
  // The trip on screen. Both modes set it, so the result page and chat never read the wrong form.
  const [trip, setTrip] = useState<{ id: number; isQuick: boolean; destination: string; startDate: string; endDate: string } | null>(null);


  const [tripDescription, setTripDescription] = useState('');
  const [suggestedLocations, setSuggestedLocations] = useState<Array<{ name: string, country: string, reason: string, duration: number }>>([]);
  const [selectedLocations, setSelectedLocations] = useState<Array<{ name: string, country: string, duration: number }>>([]);
  const [quickDates, setQuickDates] = useState({ startDate: '', endDate: '' });
  const [quickTravelers, setQuickTravelers] = useState(1);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [showAllSuggestions, setShowAllSuggestions] = useState(false);

  const [formData, setFormData] = useState<TravelFormData>({
    departureLocation: '',
    destinations: [{ name: '', duration: 3 }],
    startDate: '',
    endDate: '',
    travelers: 1,
    budget: 'moderate',
    maxBudget: undefined,
    travelStyle: 'balanced',
    interests: [],
    accommodation: 'best',
    transportPreference: 'best',
    dietaryRestrictions: 'none',
    accessibility: 'none',
    additionalNotes: ''
  });


  useEffect(() => {
    if (destinationParam) {
      try {
        const destinationData = JSON.parse(decodeURIComponent(destinationParam));


        if (destinationData.description) {
          // The home page search sends the same text as both name and description.
          const description = destinationData.name === destinationData.description
            ? destinationData.description
            : `I want to visit ${destinationData.name}. ${destinationData.description}`;
          setTripDescription(description);


          setTimeout(() => {
            generateLocationSuggestions(description);
          }, 500);
        }


        if (destinationData.name && destinationData.name !== destinationData.description) {
          setFormData(prev => ({
            ...prev,
            destinations: [{ name: destinationData.name, duration: 3 }]
          }));
        }
      } catch (error) {
        console.error('Error parsing destination parameter:', error);
      }
    }
  }, [destinationParam]);

  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [departureCity, setDepartureCity] = useState<string>('');
  const [isLoadingLocation, setIsLoadingLocation] = useState(false);
  const [wantsHotelRecommendations, setWantsHotelRecommendations] = useState(true);
  const [wantsFlightBooking, setWantsFlightBooking] = useState(true);
  const [wantsLocalExperiences, setWantsLocalExperiences] = useState(true);
  const [detectedInterests, setDetectedInterests] = useState<string[]>(['sightseeing', 'local culture', 'food experiences']);
  const [selectedInterests, setSelectedInterests] = useState<string[]>(['sightseeing', 'local culture', 'food experiences']);
  const [customInterest, setCustomInterest] = useState('');


  useEffect(() => {
    const detectUserLocation = async () => {
      setIsLoadingLocation(true);
      try {

        const geoResponse = await fetch('https://ipapi.co/json/');
        if (!geoResponse.ok) {
          console.warn('Rate limited or blocked from location detection, skipping autodetect.');
          return;
        }

        const geoData = await geoResponse.json();

        if (geoData.city) {

          setDepartureCity(geoData.city);
        } else {

          setDepartureCity('New York');
        }
      } catch (error) {
        console.error('Error detecting location:', error);
        setDepartureCity('New York');
      } finally {
        setIsLoadingLocation(false);
      }
    };

    detectUserLocation();
  }, []);

  const [isChatOpen, setIsChatOpen] = useState(false);
  const [currentItinerary, setCurrentItinerary] = useState<StructuredItinerary | null>(null);


  const handleItineraryUpdate = (updatedItinerary: StructuredItinerary) => {
    setItinerary(updatedItinerary);
    setCurrentItinerary(updatedItinerary);
  };

  const toggleChat = () => {
    setIsChatOpen(!isChatOpen);
  };


  const [aiSuggestions, setAiSuggestions] = useState<Array<{ name: string, description: string, icon: string, category: string }>>([]);
  const [customInterests, setCustomInterests] = useState('');

  const [locationSuggestions, setLocationSuggestions] = useState<Array<{ id: string, place_name: string }>>([]);
  const [activeLocationIndex, setActiveLocationIndex] = useState<number | null>(null);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);

  useEffect(() => {
    if (activeLocationIndex === null) {
      setLocationSuggestions([]);
      return;
    }

    const currentName = formData.destinations[activeLocationIndex]?.name;
    
    if (!currentName || currentName.length < 2) {
      setLocationSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingLocation(true);
      try {
        const response = await fetch(`/api/location-search?q=${encodeURIComponent(currentName)}`);
        if (response.ok) {
          const data = await response.json();
          setLocationSuggestions(data.suggestions || []);
        } else {
          setLocationSuggestions([]);
        }
      } catch (error) {
        console.error('Error fetching location suggestions:', error);
        setLocationSuggestions([]);
      } finally {
        setIsSearchingLocation(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [activeLocationIndex, activeLocationIndex !== null ? formData.destinations[activeLocationIndex]?.name : '']);

  // Auto-calculate return date based on total duration
  useEffect(() => {
    if (formData.startDate && formData.destinations && formData.destinations.length > 0) {
      const totalDays = formData.destinations.reduce((sum, dest) => sum + (Number(dest.duration) || 0), 0);
      if (totalDays >= 1) {
        const start = new Date(formData.startDate);
        if (!isNaN(start.getTime())) {
          const endDate = new Date(start);
          endDate.setDate(endDate.getDate() + totalDays - 1); // the start date is day 1

          const formattedReturnDate = endDate.toISOString().split('T')[0];

          if (formData.endDate !== formattedReturnDate) {
            setFormData(prev => ({ ...prev, endDate: formattedReturnDate }));
          }
        }
      }
    }
  }, [formData.startDate, formData.destinations]);


  useEffect(() => {
    if (step === 3 && formData.destinations.length > 0 && formData.destinations[0].name.trim()) {
      const timer = setTimeout(() => {
        loadAiSuggestions();
      }, 500);

      return () => clearTimeout(timer);
    }
  }, [step, formData.destinations.map(d => d.name).join(','), formData.travelStyle]);

  const updateFormData = <K extends keyof TravelFormData>(field: K, value: TravelFormData[K]) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const addDestination = () => {
    setFormData(prev => ({
      ...prev,
      destinations: [...prev.destinations, { name: '', duration: 3 }]
    }));
  };

  const removeDestination = (index: number) => {
    if (formData.destinations.length > 1) {
      setFormData(prev => ({
        ...prev,
        destinations: prev.destinations.filter((_, i) => i !== index)
      }));
    }
  };

  const updateDestination = (index: number, field: keyof Destination, value: string | number) => {
    setFormData(prev => ({
      ...prev,
      destinations: prev.destinations.map((dest, i) =>
        i === index ? { ...dest, [field]: value } : dest
      )
    }));
  };

  const handleInterestChange = (interest: string, checked: boolean) => {
    setError(null);
    if (checked) {
      updateFormData('interests', [...formData.interests, interest]);
    } else {
      updateFormData('interests', formData.interests.filter(i => i !== interest));
    }
  };


  const loadAiSuggestions = async () => {
    if (formData.destinations.length === 0 || !formData.destinations[0].name.trim()) {
      return;
    }

    setLoadingSuggestions(true);
    try {
      const response = await fetch('/api/ai-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          destinations: formData.destinations,
          travelStyle: formData.travelStyle
        })
      });

      if (response.ok) {
        const data = await response.json();
        setAiSuggestions(data.suggestions || []);
      }
    } catch (error) {
      console.error('Error loading AI suggestions:', error);
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const handleCustomInterestsSubmit = () => {
    if (customInterests.trim()) {
      const newInterests = customInterests.split(',').map(i => i.trim()).filter(i => i);
      const allInterests = [...new Set([...formData.interests, ...newInterests])];
      updateFormData('interests', allInterests);
      setCustomInterests('');
    }
  };

  const validateStep = (currentStep: number): boolean => {
    setError(null);

    if (currentStep === 1) {
      if (!formData.departureLocation.trim()) {
        setError('Please enter your departure location');
        return false;
      }

      const emptyDestinations = formData.destinations.filter(dest => !dest.name.trim());
      if (emptyDestinations.length > 0) {
        setError('Please enter names for all destinations');
        return false;
      }

      const totalDuration = formData.destinations.reduce((sum, dest) => sum + dest.duration, 0);
      if (totalDuration < 1) {
        setError('Total trip duration must be at least 1 day');
        return false;
      }
    } else if (currentStep === 2) {
      if (!formData.startDate) {
        setError('Please select a start date');
        return false;
      }
      if (!formData.endDate) {
        setError('Please select an end date');
        return false;
      }

      const start = new Date(formData.startDate);
      const end = new Date(formData.endDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (start < today) {
        setError('Start date cannot be in the past');
        return false;
      }

      if (end < start) {
        setError('End date cannot be before start date');
        return false;
      }

      const tripDuration = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      const plannedDuration = formData.destinations.reduce((sum, dest) => sum + dest.duration, 0);

      if (tripDuration < plannedDuration) {
        setError(`Your planned destinations need ${plannedDuration} days, but your trip is only ${tripDuration} days. Please adjust the dates or destination durations.`);
        return false;
      }

      if (formData.budget === 'custom' && (!formData.maxBudget || formData.maxBudget <= 0)) {
        setError('Please enter a valid budget amount');
        return false;
      }
    } else if (currentStep === 3) {
      if (formData.interests.length === 0) {
        setError('Please select at least one interest to help us personalize your trip');
        return false;
      }
    }

    return true;
  };

  const handleNext = () => {
    if (validateStep(step)) {
      setStep(step + 1);
    }
  };

  const handleBack = () => {
    setStep(step - 1);
    setError(null);
  };

  const generateItinerary = async () => {
    if (!validateStep(3)) return;

    setIsLoading(true);
    setError(null);

    try {
      const enhancedFormData = {
        ...formData,
        wantsHotelRecommendations,
        wantsFlightBooking,
        wantsLocalExperiences: true,
        additionalNotes: `${formData.additionalNotes}\n\nSpecial Requests:\n- Hotel recommendations: ${wantsHotelRecommendations ? 'Yes' : 'No'}\n- Flight booking assistance: ${wantsFlightBooking ? 'Yes' : 'No'}\n- Local experiences: Yes`
      };

      const response = await fetch('/api/generate-itinerary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(enhancedFormData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to generate itinerary');
      }

      const data = await response.json();

      if (typeof data === 'object' && data.overview) {
        setItinerary(data);
        setIsStructured(true);
        setCurrentItinerary(data as StructuredItinerary);
      } else {
        setItinerary(data);
        setIsStructured(false);
        setCurrentItinerary(null);
      }

      setTrip({
        id: Date.now(),
        isQuick: false,
        destination: formData.destinations.map(d => d.name).join(', '),
        startDate: formData.startDate,
        endDate: formData.endDate
      });
      setStep(4);
    } catch (error) {
      console.error('Error generating itinerary:', error);
      setError(error instanceof Error ? error.message : 'Failed to generate itinerary. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };


  const generateLocationSuggestions = async (description = tripDescription) => {
    if (!description.trim()) {
      setError('Please describe your ideal trip');
      return;
    }

    setLoadingSuggestions(true);
    setError(null);

    try {
      const response = await fetch('/api/quick-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description })
      });

      if (!response.ok) {
        throw new Error('Failed to get suggestions');
      }

      const data = await response.json();
      setSuggestedLocations(data.locations || []);
      setShowAllSuggestions(false);
      setStep(0.5);
    } catch (error) {
      console.error('Error getting suggestions:', error);
      setError('Failed to get location suggestions. Please try again.');
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const getMoreSuggestions = async () => {
    if (!tripDescription.trim()) return;

    setLoadingSuggestions(true);

    try {
      const response = await fetch('/api/quick-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: tripDescription + " Please suggest some alternative and more unique destinations, including hidden gems and off-the-beaten-path locations."
        })
      });

      if (!response.ok) {
        throw new Error('Failed to get more suggestions');
      }

      const data = await response.json();

      const newLocations = data.locations || [];
      const existingNames = suggestedLocations.map(loc => loc.name);
      const uniqueNewLocations = newLocations.filter((loc: { name: string, country: string, reason: string, duration: number }) =>
        !existingNames.includes(loc.name)
      );

      setSuggestedLocations(prev => [...prev, ...uniqueNewLocations]);
    } catch (error) {
      console.error('Error getting more suggestions:', error);
      setError('Failed to get more suggestions. Please try again.');
    } finally {
      setLoadingSuggestions(false);
    }
  };

  const generateQuickItinerary = async () => {
    if (selectedLocations.length === 0) {
      setError('Please select at least one location');
      return;
    }

    if (!quickDates.startDate || !quickDates.endDate) {
      setError('Please select your travel dates');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {


      const analyzeTripDescription = async () => {
        try {
          const response = await fetch('/api/analyze-trip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ description: tripDescription })
          });

          if (response.ok) {
            const parsed = await response.json();
            if (parsed.interests && Array.isArray(parsed.interests) && parsed.interests.length > 0) {
              setDetectedInterests(parsed.interests);
              setSelectedInterests(parsed.interests);
            }
            return parsed;
          }
        } catch (error) {
          console.error('Error analyzing trip description:', error);
        }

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
      };


      const enhancedPreferences = await analyzeTripDescription();


      const gatherComprehensiveData = async () => {
        const dataPromises = selectedLocations.map(async (location) => {
          const destName = `${location.name}, ${location.country}`;

          try {

            const [weatherData, placesData, uniqueActivities, aiSuggestions] = await Promise.all([

              fetch('/api/weather', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ destination: location.name })
              }).then(res => res.ok ? res.json() : null).catch(() => null),


              fetch('/api/places', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  destination: location.name,
                  interests: enhancedPreferences.interests
                })
              }).then(res => res.ok ? res.json() : null).catch(() => null),


              fetch('/api/discover-activities', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  destination: location.name,
                  interests: enhancedPreferences.interests,
                  travelStyle: enhancedPreferences.travelStyle
                })
              }).then(res => res.ok ? res.json() : null).catch(() => null),


              fetch('/api/local-insights', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  destination: location.name,
                  interests: enhancedPreferences.interests,
                  travelStyle: enhancedPreferences.travelStyle,
                  budget: enhancedPreferences.budget,
                  dates: `${quickDates.startDate} to ${quickDates.endDate}`,
                  duration: location.duration
                })
              }).then(res => res.ok ? res.json() : null).catch(() => null)
            ]);

            return {
              destination: destName,
              location,
              weatherData,
              placesData,
              uniqueActivities: uniqueActivities?.activities || [],
              aiSuggestions
            };
          } catch (error) {
            console.error(`Error gathering data for ${destName}:`, error);
            return {
              destination: destName,
              location,
              weatherData: null,
              placesData: null,
              uniqueActivities: [],
              aiSuggestions: null
            };
          }
        });

        return Promise.all(dataPromises);
      };

      const comprehensiveData = await gatherComprehensiveData();


      const quickFormData = {
        departureLocation: departureCity || 'Auto-detecting your location...',
        destinations: selectedLocations.map(loc => ({ name: `${loc.name}, ${loc.country}`, duration: loc.duration })),
        startDate: quickDates.startDate,
        endDate: quickDates.endDate,
        travelers: quickTravelers,
        budget: enhancedPreferences.budget,
        maxBudget: enhancedPreferences.budget === 'premium' ? 5000 : enhancedPreferences.budget === 'moderate' ? 2000 : 1000,
        travelStyle: enhancedPreferences.travelStyle,
        interests: selectedInterests.length > 0 ? selectedInterests : enhancedPreferences.interests,
        accommodation: enhancedPreferences.accommodation,
        transportPreference: enhancedPreferences.transportPreference,
        dietaryRestrictions: enhancedPreferences.dietaryRestrictions,
        accessibility: enhancedPreferences.specialNeeds?.includes('accessibility') ? 'wheelchair' : 'none',
        additionalNotes: `Enhanced Quick Mode Analysis:

ORIGINAL TRIP DESCRIPTION: ${tripDescription}

COMPREHENSIVE DATA GATHERED:
${comprehensiveData.map(dest => `
${dest.destination}:
 - Weather: ${dest.weatherData ? `${dest.weatherData.current?.temperature}°C, ${dest.weatherData.current?.description}. Forecast: ${dest.weatherData.forecast?.slice(0, 3).map((f: WeatherForecast) => `${f.date}: ${f.temperature.min}-${f.temperature.max}°C`).join(', ')}` : 'Data unavailable'}
 - Top Attractions: ${dest.placesData?.categories?.attractions?.slice(0, 3).map((p: PlaceData) => `${p.name} (${p.rating || 'No rating'})`).join(', ') || 'Standard attractions'}
 - Unique Activities: ${dest.uniqueActivities.slice(0, 3).map((a: ActivityData) => `${a.name} (${a.duration || '2-3 hours'})`).join(', ') || 'Standard activities'}
 - Best Dining: ${dest.placesData?.categories?.dining?.slice(0, 2).map((p: PlaceData) => `${p.name} (${p.category})`).join(', ') || 'Local restaurants'}
 - Local Insights: ${dest.aiSuggestions ? `Hidden gems: ${dest.aiSuggestions.hiddenGems?.slice(0, 2).join(', ') || 'Local favorites'} | Cultural tips: ${dest.aiSuggestions.culturalTips?.slice(0, 1).join(', ') || 'Respect local customs'} | Food highlights: ${dest.aiSuggestions.foodRecommendations?.slice(0, 1).join(', ') || 'Try local cuisine'}` : 'Standard local recommendations'}
`).join('')}

ENHANCED PREFERENCES DETECTED:
- Travel Style: ${enhancedPreferences.travelStyle}
- Budget Level: ${enhancedPreferences.budget}
- Key Interests: ${selectedInterests.length > 0 ? selectedInterests.join(', ') : enhancedPreferences.interests.join(', ')}
- Group Type: ${enhancedPreferences.groupType}
- Accommodation Preference: ${enhancedPreferences.accommodation}

REAL-TIME INTELLIGENCE:
- Weather conditions and packing recommendations included
- Current local events and seasonal considerations
- Verified attraction ratings and locations
- Unique activity recommendations with booking guidance
- Local dining scene with authentic options
- Transport and logistics insights

This quick mode now includes the same comprehensive data gathering as detailed mode, with real-time weather, places discovery, unique activity research, and enhanced preference analysis.`,

        wantsHotelRecommendations: wantsHotelRecommendations,
        wantsFlightBooking: wantsFlightBooking,
        wantsLocalExperiences: wantsLocalExperiences,

        comprehensiveData: comprehensiveData
      };


      const response = await fetch('/api/generate-itinerary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(quickFormData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to generate itinerary');
      }

      const data = await response.json();

      if (typeof data === 'object' && data.overview) {
        setItinerary(data);
        setIsStructured(true);
        setCurrentItinerary(data as StructuredItinerary);
      } else {
        setItinerary(data);
        setIsStructured(false);
        setCurrentItinerary(null);
      }

      setTrip({
        id: Date.now(),
        isQuick: true,
        destination: selectedLocations.map(l => l.name).join(', '),
        startDate: quickDates.startDate,
        endDate: quickDates.endDate
      });
      setStep(4);
    } catch (error) {
      console.error('Error generating enhanced quick itinerary:', error);
      setError(error instanceof Error ? error.message : 'Failed to generate itinerary. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const toggleInterest = (interest: string) => {
    if (selectedInterests.includes(interest)) {
      setSelectedInterests(prev => prev.filter(i => i !== interest));
    } else {
      setSelectedInterests(prev => [...prev, interest]);
    }
  };

  const today = new Date().toISOString().split('T')[0];
  const totalDays = formData.destinations.reduce((sum, dest) => sum + (Number(dest.duration) || 0), 0);
  const heading = isLoading ? null : STEP_HEADINGS[step];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-12 sm:px-6 lg:px-8">
      {step >= 1 && !isLoading && <StepTracker step={step} />}

      {heading && (
        <div className="text-center mb-8">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">{heading.title}</h1>
          <p className="mt-2 text-slate-600 dark:text-night-muted max-w-2xl mx-auto">{heading.subtitle}</p>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-6 p-4 rounded-2xl flex items-center gap-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading && (
        <div className="card-elevated">
          <LoadingPanel />
        </div>
      )}

      {!isLoading && step === 0 && (
        <div className="space-y-6">
          <section className="card-elevated p-5 sm:p-8">
            <SectionHeading icon={Sparkles} title="Describe your trip" hint="Roavo suggests places, then plans the days." />
            <textarea
              value={tripDescription}
              onChange={(e) => setTripDescription(e.target.value)}
              rows={5}
              aria-label="Describe your trip"
              className="form-input resize-none"
              placeholder="A relaxed 5-day trip to Rajasthan for two. We love forts, street food and local markets, on a moderate budget."
            />
            <button
              onClick={() => generateLocationSuggestions()}
              disabled={loadingSuggestions || !tripDescription.trim()}
              className="btn-primary mt-4 w-full sm:w-auto !py-3"
            >
              {loadingSuggestions ? <Loader2 className="w-5 h-5 mr-2 animate-spin" /> : <Sparkles className="w-5 h-5 mr-2" />}
              {loadingSuggestions ? 'Finding destinations…' : 'Get AI Suggestions'}
            </button>
          </section>

          <section className="card-elevated p-5 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="flex-1 [&>div]:mb-0">
              <SectionHeading icon={SlidersHorizontal} title="Already know where you're going?" hint="Choose the cities, dates, budget and interests yourself in three short steps." />
            </div>
            <button onClick={() => setStep(1)} className="btn-secondary w-full sm:w-auto shrink-0 !py-3">
              Start Detailed Planning
              <ArrowRight className="w-5 h-5 ml-2" />
            </button>
          </section>
        </div>
      )}

      {!isLoading && step === 0.5 && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(showAllSuggestions ? suggestedLocations : suggestedLocations.slice(0, 6)).map((location) => {
              const isSelected = selectedLocations.some(sel => sel.name === location.name);
              return (
                <button
                  key={location.name}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedLocations(isSelected
                    ? selectedLocations.filter(sel => sel.name !== location.name)
                    : [...selectedLocations, location])}
                  className={`p-5 rounded-2xl border text-left flex flex-col transition-colors ${isSelected
                    ? 'border-teal-500 ring-1 ring-teal-500 bg-teal-50/70 dark:bg-teal-400/15'
                    : 'border-slate-200 dark:border-night-line bg-white dark:bg-night-card hover:border-teal-300 dark:hover:border-teal-700'
                    }`}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span>
                      <span className="block text-lg font-semibold text-slate-900 dark:text-white">{location.name}</span>
                      <span className="block text-sm text-slate-500 dark:text-night-muted">{location.country} · {location.duration} {location.duration === 1 ? 'day' : 'days'}</span>
                    </span>
                    <span className={`w-6 h-6 shrink-0 rounded-full border flex items-center justify-center ${isSelected ? 'bg-teal-600 border-teal-600 text-white' : 'border-slate-300 dark:border-night-edge'}`}>
                      {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                    </span>
                  </span>
                  <span className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-night-soft">{location.reason}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap justify-center gap-3">
            {suggestedLocations.length > 6 && !showAllSuggestions && (
              <button onClick={() => setShowAllSuggestions(true)} className="btn-secondary">
                Show {suggestedLocations.length - 6} more
                <ChevronDown className="w-4 h-4 ml-2" />
              </button>
            )}
            <button
              onClick={() => { setShowAllSuggestions(true); getMoreSuggestions(); }}
              disabled={loadingSuggestions}
              className="btn-secondary disabled:opacity-50"
            >
              {loadingSuggestions ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
              Suggest other places
            </button>
          </div>

          {selectedLocations.length > 0 && (
            <section className="card-elevated p-5 sm:p-8">
              <SectionHeading icon={Calendar} title="Trip details" hint={selectedLocations.map(l => l.name).join(', ')} />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label>
                  <span className="form-label">Start date</span>
                  <input
                    type="date"
                    value={quickDates.startDate}
                    onChange={(e) => setQuickDates(prev => ({ ...prev, startDate: e.target.value }))}
                    min={today}
                    className="form-input"
                  />
                </label>
                <label>
                  <span className="form-label">End date</span>
                  <input
                    type="date"
                    value={quickDates.endDate}
                    onChange={(e) => setQuickDates(prev => ({ ...prev, endDate: e.target.value }))}
                    min={quickDates.startDate || today}
                    className="form-input"
                  />
                </label>
                <label>
                  <span className="form-label">Travelers</span>
                  <select value={quickTravelers} onChange={(e) => setQuickTravelers(parseInt(e.target.value))} className="form-input">
                    {TRAVELER_COUNTS.map((num) => (
                      <option key={num} value={num}>{num} {num === 1 ? 'person' : 'people'}</option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="button"
                aria-expanded={showAdvancedSettings}
                onClick={() => setShowAdvancedSettings(prev => !prev)}
                className="mt-6 inline-flex items-center text-sm font-semibold text-teal-700 dark:text-teal-400"
              >
                More options
                {showAdvancedSettings ? <ChevronUp className="w-4 h-4 ml-1" /> : <ChevronDown className="w-4 h-4 ml-1" />}
              </button>

              {showAdvancedSettings && (
                <div className="mt-4 space-y-6">
                  <label className="block">
                    <span className="form-label">Departure city</span>
                    <input
                      type="text"
                      value={departureCity}
                      onChange={(e) => setDepartureCity(e.target.value)}
                      placeholder={isLoadingLocation ? 'Detecting your location…' : 'Enter your departure city'}
                      className="form-input"
                    />
                  </label>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <ToggleRow icon={BedDouble} label="Hotels" description="Suggest places to stay" checked={wantsHotelRecommendations} onChange={setWantsHotelRecommendations} />
                    <ToggleRow icon={Plane} label="Flights" description="Suggest flight options" checked={wantsFlightBooking} onChange={setWantsFlightBooking} />
                    <ToggleRow icon={Ticket} label="Activities" description="Find activity booking links" checked={wantsLocalExperiences} onChange={setWantsLocalExperiences} />
                  </div>

                  <div>
                    <span className="form-label">Interests</span>
                    <div className="flex flex-wrap gap-2 mb-3">
                      {detectedInterests.map((interest) => (
                        <Chip key={interest} selected={selectedInterests.includes(interest)} onClick={() => toggleInterest(interest)}>{interest}</Chip>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={customInterest}
                      onChange={(e) => setCustomInterest(e.target.value)}
                      placeholder="Add an interest and press Enter"
                      aria-label="Add an interest"
                      className="form-input"
                      onKeyDown={(e) => {
                        const value = customInterest.trim();
                        if (e.key === 'Enter' && value) {
                          e.preventDefault();
                          setDetectedInterests(prev => prev.includes(value) ? prev : [...prev, value]);
                          setSelectedInterests(prev => prev.includes(value) ? prev : [...prev, value]);
                          setCustomInterest('');
                        }
                      }}
                    />
                  </div>
                </div>
              )}
            </section>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-3">
            <button
              onClick={() => {
                setStep(0);
                setError(null);
                setSuggestedLocations([]);
                setSelectedLocations([]);
              }}
              className="btn-secondary !py-3"
            >
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </button>
            <button onClick={generateQuickItinerary} disabled={selectedLocations.length === 0} className="btn-primary !py-3">
              <Sparkles className="w-5 h-5 mr-2" />
              Generate My Itinerary
            </button>
          </div>
        </div>
      )}

      {!isLoading && step === 1 && (
        <div className="space-y-6">
          <section className="card-elevated p-5 sm:p-8">
            <label>
              <span className="form-label">Where are you starting from?</span>
              <input
                type="text"
                value={formData.departureLocation}
                onChange={(e) => updateFormData('departureLocation', e.target.value)}
                className="form-input"
                placeholder="City or airport, e.g. Delhi"
              />
            </label>
          </section>

          {/* No overflow clipping here: the suggestion list hangs below the card. */}
          <section className="card-elevated p-5 sm:p-8">
            <SectionHeading icon={MapPin} title="Destinations" hint={`${totalDays} ${totalDays === 1 ? 'day' : 'days'} in total`} />
            <div className="space-y-5">
              {formData.destinations.map((destination, index) => (
                <div key={index} className="flex items-end gap-3">
                  <div className="flex-1 min-w-0 relative">
                    <label htmlFor={`destination-${index}`} className="form-label">City {formData.destinations.length > 1 ? index + 1 : ''}</label>
                    <input
                      id={`destination-${index}`}
                      type="text"
                      autoComplete="off"
                      value={destination.name}
                      onChange={(e) => updateDestination(index, 'name', e.target.value)}
                      onFocus={() => setActiveLocationIndex(index)}
                      onBlur={() => setTimeout(() => setActiveLocationIndex(current => current === index ? null : current), 200)}
                      className="form-input"
                      placeholder="e.g. Jaipur"
                    />

                    {activeLocationIndex === index && (locationSuggestions.length > 0 || isSearchingLocation) && (
                      <div className="absolute z-40 w-full mt-1 rounded-xl overflow-hidden bg-white dark:bg-night-inner border border-slate-200 dark:border-night-line shadow-lg text-sm text-slate-700 dark:text-night-soft">
                        {isSearchingLocation ? (
                          <div className="px-4 py-3 flex items-center text-slate-500 dark:text-night-muted">
                            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            Searching…
                          </div>
                        ) : (
                          <ul className="max-h-60 overflow-y-auto">
                            {locationSuggestions.map((suggestion) => (
                              <li
                                key={suggestion.id}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  updateDestination(index, 'name', suggestion.place_name);
                                  setActiveLocationIndex(null);
                                }}
                                className="px-4 py-3 cursor-pointer hover:bg-teal-50 dark:hover:bg-night-line"
                              >
                                {suggestion.place_name}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                  <label className="w-20 sm:w-28 shrink-0">
                    <span className="form-label">Days</span>
                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={destination.duration}
                      onChange={(e) => updateDestination(index, 'duration', parseInt(e.target.value) || 1)}
                      className="form-input"
                    />
                  </label>
                  {formData.destinations.length > 1 && (
                    <button
                      onClick={() => removeDestination(index)}
                      aria-label={`Remove city ${index + 1}`}
                      className="p-3 mb-1 shrink-0 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button onClick={addDestination} className="mt-5 inline-flex items-center text-sm font-semibold text-teal-700 dark:text-teal-400">
              <Plus className="w-4 h-4 mr-1" />
              Add another city
            </button>
          </section>

          <StepButtons onBack={() => { setStep(0); setError(null); }} onNext={handleNext} nextLabel="Continue" />
        </div>
      )}

      {!isLoading && step === 2 && (
        <div className="space-y-6">
          <section className="card-elevated p-5 sm:p-8">
            <SectionHeading icon={Calendar} title="Dates and travelers" />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label>
                <span className="form-label">Departure date</span>
                <input type="date" value={formData.startDate} onChange={(e) => updateFormData('startDate', e.target.value)} min={today} className="form-input" />
              </label>
              <label>
                <span className="form-label">Return date ({totalDays} {totalDays === 1 ? 'day' : 'days'})</span>
                <input type="date" value={formData.endDate} readOnly title="Calculated from the days in each city" className="form-input opacity-60 cursor-not-allowed" />
              </label>
              <label>
                <span className="form-label">Travelers</span>
                <select value={formData.travelers} onChange={(e) => updateFormData('travelers', parseInt(e.target.value))} className="form-input">
                  {TRAVELER_COUNTS.map((num) => (
                    <option key={num} value={num}>{num} {num === 1 ? 'person' : 'people'}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="card-elevated p-5 sm:p-8">
            <SectionHeading icon={Wallet} title="Budget" />
            <div role="radiogroup" aria-label="Budget" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {BUDGET_OPTIONS.map(option => (
                <OptionCard key={option.value} {...option} selected={formData.budget === option.value} onSelect={() => updateFormData('budget', option.value)} />
              ))}
            </div>
            {formData.budget === 'custom' && (
              <label className="block mt-5">
                <span className="form-label">Total budget for the whole trip (USD)</span>
                <input
                  type="number"
                  min="100"
                  placeholder="2000"
                  value={formData.maxBudget || ''}
                  onChange={(e) => updateFormData('maxBudget', e.target.value ? Number(e.target.value) : undefined)}
                  className="form-input"
                />
              </label>
            )}
          </section>

          <section className="card-elevated p-5 sm:p-8">
            <SectionHeading icon={Gauge} title="Travel style" />
            <div role="radiogroup" aria-label="Travel style" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TRAVEL_STYLES.map(style => (
                <OptionCard key={style.value} {...style} selected={formData.travelStyle === style.value} onSelect={() => updateFormData('travelStyle', style.value)} />
              ))}
            </div>
          </section>

          <StepButtons onBack={handleBack} onNext={handleNext} nextLabel="Continue" />
        </div>
      )}

      {!isLoading && step === 3 && (
        <div className="space-y-6">
          <section className="card-elevated p-5 sm:p-8">
            <SectionHeading icon={Heart} title="Interests" hint="Pick at least one." />
            <div className="flex flex-wrap gap-2">
              {[...new Set([...PREDEFINED_INTERESTS, ...formData.interests])].map((interest) => {
                const isSelected = formData.interests.includes(interest);
                return <Chip key={interest} selected={isSelected} onClick={() => handleInterestChange(interest, !isSelected)}>{interest}</Chip>;
              })}
            </div>
            <div className="flex gap-3 mt-4">
              <input
                type="text"
                value={customInterests}
                onChange={(e) => setCustomInterests(e.target.value)}
                placeholder="Add your own, separated by commas"
                aria-label="Add your own interests"
                className="form-input"
                onKeyDown={(e) => e.key === 'Enter' && handleCustomInterestsSubmit()}
              />
              <button onClick={handleCustomInterestsSubmit} className="btn-secondary shrink-0">Add</button>
            </div>

            {loadingSuggestions && (
              <p className="flex items-center mt-6 text-sm text-slate-500 dark:text-night-muted">
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Finding ideas for {formData.destinations.map(d => d.name).join(', ')}…
              </p>
            )}
            {aiSuggestions.length > 0 && (
              <div className="mt-6">
                <h4 className="form-label">Ideas for {formData.destinations.map(d => d.name).join(', ')}</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {aiSuggestions.map((suggestion) => {
                    const isSelected = formData.interests.includes(suggestion.name);
                    return (
                      <button
                        key={suggestion.name}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleInterestChange(suggestion.name, !isSelected)}
                        className={`p-4 rounded-2xl border text-left transition-colors ${isSelected
                          ? 'border-teal-500 ring-1 ring-teal-500 bg-teal-50/70 dark:bg-teal-400/15'
                          : 'border-slate-200 dark:border-night-line bg-white dark:bg-night-inner hover:border-teal-300 dark:hover:border-teal-700'
                          }`}
                      >
                        <span className="block font-medium text-slate-900 dark:text-white">{suggestion.name}</span>
                        <span className="block text-sm text-slate-500 dark:text-night-muted">{suggestion.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          <section className="card-elevated p-5 sm:p-8">
            <SectionHeading icon={BedDouble} title="Hotels and flights" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <ToggleRow icon={BedDouble} label="Hotel suggestions" description="Suggest places to stay" checked={wantsHotelRecommendations} onChange={setWantsHotelRecommendations} />
              <ToggleRow icon={Plane} label="Flight suggestions" description="Suggest flight options" checked={wantsFlightBooking} onChange={setWantsFlightBooking} />
            </div>
          </section>

          {wantsHotelRecommendations && (
            <section className="card-elevated p-5 sm:p-8">
              <SectionHeading icon={Building2} title="Where would you like to stay?" />
              <div role="radiogroup" aria-label="Stay" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ACCOMMODATION_TYPES.map(type => (
                  <OptionCard key={type.value} {...type} selected={formData.accommodation === type.value} onSelect={() => updateFormData('accommodation', type.value)} />
                ))}
              </div>
            </section>
          )}

          <section className="card-elevated p-5 sm:p-8">
            <SectionHeading icon={TrainFront} title="How would you like to get around?" />
            <div role="radiogroup" aria-label="Transport" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {TRANSPORT_OPTIONS.map(option => (
                <OptionCard key={option.value} {...option} selected={formData.transportPreference === option.value} onSelect={() => updateFormData('transportPreference', option.value)} />
              ))}
            </div>
          </section>

          <section className="card-elevated p-5 sm:p-8">
            <SectionHeading icon={NotebookPen} title="Anything else?" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label>
                <span className="form-label">Dietary needs</span>
                <select value={formData.dietaryRestrictions} onChange={(e) => updateFormData('dietaryRestrictions', e.target.value)} className="form-input">
                  {DIETARY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label>
                <span className="form-label">Accessibility needs</span>
                <select value={formData.accessibility} onChange={(e) => updateFormData('accessibility', e.target.value)} className="form-input">
                  {ACCESSIBILITY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="sm:col-span-2">
                <span className="form-label">Notes</span>
                <textarea
                  value={formData.additionalNotes}
                  onChange={(e) => updateFormData('additionalNotes', e.target.value)}
                  rows={3}
                  className="form-input resize-none"
                  placeholder="Special occasions, places you must see, things to avoid"
                />
              </label>
            </div>
          </section>

          <StepButtons onBack={handleBack} onNext={generateItinerary} nextLabel="Generate My Itinerary" />
        </div>
      )}

      {!isLoading && step === 4 && itinerary && trip && (
        <div className="space-y-6">
          <ItineraryDisplay
            key={trip.id}
            itinerary={itinerary}
            destination={trip.destination}
            startDate={trip.startDate}
            endDate={trip.endDate}
            isStructured={isStructured}
            wantsHotelRecommendations={wantsHotelRecommendations}
            wantsFlightBooking={wantsFlightBooking}
          />
          <div className="flex flex-col sm:flex-row justify-center gap-3">
            <button onClick={() => { setStep(trip.isQuick ? 0.5 : 3); setError(null); }} className="btn-secondary !py-3">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Change preferences
            </button>
            <button
              onClick={() => {
                setStep(0);
                setItinerary(null);
                setCurrentItinerary(null);
                setIsChatOpen(false);
              }}
              className="btn-primary !py-3"
            >
              <Plus className="w-5 h-5 mr-2" />
              Plan another trip
            </button>
          </div>
        </div>
      )}

      {/* The chat edits an existing trip, so it only appears once there is one. */}
      {!isLoading && step === 4 && currentItinerary && trip && (
        <TravelAssistantChat
          key={trip.id}
          itinerary={currentItinerary}
          onItineraryUpdate={handleItineraryUpdate}
          userPreferences={{
            budget: formData.budget,
            travelStyle: formData.travelStyle,
            interests: trip.isQuick ? selectedInterests : formData.interests,
            travelers: trip.isQuick ? quickTravelers : formData.travelers
          }}
          isOpen={isChatOpen}
          onToggle={toggleChat}
        />
      )}
    </div>
  );
}

function StepButtons({ onBack, onNext, nextLabel }: { onBack: () => void; onNext: () => void; nextLabel: string }) {
  return (
    <div className="flex justify-between gap-3">
      <button onClick={onBack} className="btn-secondary !py-3">
        <ArrowLeft className="w-4 h-4 mr-2" />
        Back
      </button>
      <button onClick={onNext} className="btn-primary !py-3">
        {nextLabel}
        <ArrowRight className="w-5 h-5 ml-2" />
      </button>
    </div>
  );
}

export default function PlannerPage() {
  return (
    <Suspense fallback={<div className="py-24 text-center text-slate-500">Loading planner…</div>}>
      <PlannerPageClient />
    </Suspense>
  );
}