'use client';

import { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import { StructuredItinerary } from '@/types/travel';
import { getDestinationHeroImage, getActivityThumbnails, optimizeImageUrl, UnsplashImage } from '@/lib/utils/unsplash';
import { BedDouble, Calendar, Clock, FileText, Globe, Lightbulb, MapPin, Navigation, Plane, Star, Ticket, Wallet } from 'lucide-react';
import BookingLinksDisplay from './BookingLinksDisplay';
import jsPDF from 'jspdf';

interface ItineraryDisplayProps {
  itinerary: StructuredItinerary | string;
  destination: string;
  startDate: string;
  endDate: string;
  isStructured: boolean;
  wantsHotelRecommendations?: boolean;
  wantsFlightBooking?: boolean;
  showActivityImages?: boolean;
}

interface DestinationImages {
  [key: string]: {
    heroImage: UnsplashImage;
    activityImages: { [activityName: string]: UnsplashImage | null };
  };
}

// jsPDF's built-in fonts only cover Western European characters. Anything else
// (the AI likes non-breaking hyphens and arrows) garbles the whole line.
function toPdfText(text: string): string {
  return text
    .replace(/[\u2010\u2011\u2212]/g, '-')
    .replace(/[\u00A0\u2000-\u200A\u202F]/g, ' ')
    .replace(/\u2192/g, 'to')
    .replace(/\u20B9\s*/g, 'Rs ')
    .replace(/[^\n\x20-\x7E\u00A1-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC]/g, char =>
      char.normalize('NFD').replace(/[^\x20-\x7E]/g, ''));
}

export default function ItineraryDisplay({ 
  itinerary, 
  destination, 
  startDate, 
  endDate,
  isStructured,
  wantsHotelRecommendations = true,
  wantsFlightBooking = true,
  showActivityImages = true  
}: ItineraryDisplayProps) {
  
  
  const [isDownloading, setIsDownloading] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [activeDay, setActiveDay] = useState<number>(1);
  const [images, setImages] = useState<DestinationImages>({});
  const [loadingImages, setLoadingImages] = useState(true);

  const formatDate = (dateString: string) => { 
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const data = isStructured && typeof itinerary !== 'string' 
    ? itinerary as StructuredItinerary
    : null;

  
  useEffect(() => {
    if (data) {
      
      const sortedData = JSON.parse(JSON.stringify(data)) as StructuredItinerary;

      
      sortedData.itinerary.days.forEach(day => {
        day.activities.sort((a, b) => {
          
          const getTimeValue = (timeStr: string) => {
            
            const timeMatch = timeStr.match(/^(\d{1,2}):?(\d{2})?\s*(AM|PM)?$/i);
            
            if (timeMatch) {
              let hours = parseInt(timeMatch[1], 10);
              const minutes = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
              const period = timeMatch[3]?.toUpperCase();
              
              
              if (period === 'PM' && hours < 12) {
                hours += 12;
              } else if (period === 'AM' && hours === 12) {
                hours = 0;
              }
              
              return hours * 60 + minutes; 
            }
            
            return 0; 
          };
          
          return getTimeValue(a.time) - getTimeValue(b.time);
        });
      });
      
      
      if (typeof itinerary !== 'string') {
        
        (itinerary as StructuredItinerary).itinerary.days = sortedData.itinerary.days;
      }
    }
  }, [data, itinerary]);

  
  useEffect(() => {
    async function loadImages() {
      if (!data) return;
      
      setLoadingImages(true);
      const newImages: DestinationImages = {};
      
      
      const destinationActivities = new Map<string, string[]>();
      
      
      data.itinerary.days.forEach(day => {
        if (!destinationActivities.has(day.destination)) {
          destinationActivities.set(day.destination, []);
        }
        const activities = destinationActivities.get(day.destination)!;
        day.activities.forEach(activity => {
          if (!activities.includes(activity.name)) {
            activities.push(activity.name);
          }
        });
      });
      
      
      data.destinations.forEach(dest => {
        if (!destinationActivities.has(dest.name)) {
          destinationActivities.set(dest.name, []);
        }
        const activities = destinationActivities.get(dest.name)!;
        dest.activities?.forEach(activity => {
          if (!activities.includes(activity.name)) {
            activities.push(activity.name);
          }
        });
      });
      
      
      for (const [destName, activityNames] of destinationActivities) {
          console.log(`Loading individual images for ${destName} with ${activityNames.length} activities:`, activityNames);
          
          
          const heroImage = await getDestinationHeroImage(destName);
          
          newImages[destName] = {
            heroImage: heroImage,
            activityImages: {}
          };
          
        
          const activityImagePromises = activityNames.map(async (activityName) => {
            if (!showActivityImages) {
              return { activityName, image: null };
            }
            console.log(`Fetching image for activity: ${activityName}`);
            const activityImage = await getActivityThumbnails(activityName, destName);
            return { activityName, image: activityImage };
          });
            
        const activityImageResults = await Promise.all(activityImagePromises);
            
        
        activityImageResults.forEach(({ activityName, image }) => {
              newImages[destName].activityImages[activityName] = image;
            });
      }
      
      console.log('Loaded images for destinations:', Object.keys(newImages));
      Object.entries(newImages).forEach(([dest, imgs]) => {
        console.log(`${dest}: ${Object.keys(imgs.activityImages).length} activity images`);
      });
      
      setImages(newImages);
      setLoadingImages(false);
    }
    
    loadImages();
  }, [data]);

  const availableTabs = [
    'overview',
    'daily-plan',
    ...(wantsFlightBooking ? ['transport'] : []),
    ...(wantsHotelRecommendations ? ['accommodation'] : []),
    'budget',
    'booking'
  ];

  if (!availableTabs.includes(activeTab)) {
    setActiveTab(availableTabs[0]);
  }

  const downloadItinerary = async () => {
    downloadPDFItinerary();
  };
  
  const downloadPDFItinerary = async () => {
    setIsDownloading(true);
    setIsGeneratingPDF(true);
    
    try {
      // Clean every string once, up front, so wrapping is measured on the text that gets printed.
      const pdfData: StructuredItinerary | null = data ? JSON.parse(toPdfText(JSON.stringify(data))) : null;
      const pdfDestination = toPdfText(destination);

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      
      
      pdf.setFillColor(13, 148, 136); 
      pdf.rect(0, 0, pdf.internal.pageSize.getWidth(), 25, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(16);
      pdf.text(`Travel Itinerary: ${pdfDestination}`, 10, 10);
      pdf.setFontSize(11);
      pdf.text(`${formatDate(startDate)} to ${formatDate(endDate)}`, 10, 18);
      
      
      pdf.setTextColor(0, 0, 0);
      pdf.setFontSize(14);
      pdf.text('Trip Overview', 10, 35);
      pdf.setFontSize(10);
      
      if (pdfData) {
        pdf.setFont('helvetica', 'normal');
        const splitOverview = pdf.splitTextToSize(pdfData.overview, pdf.internal.pageSize.getWidth() - 20);
        pdf.text(splitOverview, 10, 45);
        
        let yPosition = 45 + (splitOverview.length * 5);
        
        
        pdf.setFontSize(14);
        pdf.setFont('helvetica', 'bold');
          pdf.text('Destinations', 10, yPosition + 10);
          pdf.setFont('helvetica', 'normal');
        yPosition += 15;
        
        pdfData.destinations.forEach((dest, index) => {
          if (yPosition > pdf.internal.pageSize.getHeight() - 30) {
            pdf.addPage();
            yPosition = 20;
          }
          
          pdf.setFontSize(12);
          pdf.setFont('helvetica', 'bold');
          pdf.text(`${index + 1}. ${dest.name} (${dest.duration} days)`, 10, yPosition);
          pdf.setFont('helvetica', 'normal');
          yPosition += 5;
          
          pdf.setFontSize(10);
          const splitDesc = pdf.splitTextToSize(dest.description, pdf.internal.pageSize.getWidth() - 20);
          pdf.text(splitDesc, 10, yPosition);
          yPosition += (splitDesc.length * 5) + 5;
          
          const splitBestTime = pdf.splitTextToSize(`Best Time to Visit: ${dest.bestTimeToVisit}`, pdf.internal.pageSize.getWidth() - 20);
          pdf.text(splitBestTime, 10, yPosition);
          yPosition += splitBestTime.length * 5;
          pdf.text(`Currency: ${dest.localCurrency}`, 10, yPosition);
          yPosition += 5;
          pdf.text(`Languages: ${dest.languages}`, 10, yPosition);
          yPosition += 10;
        });
        
        
        pdf.addPage();
        yPosition = 20;
        pdf.setFontSize(14);
        pdf.setFont('helvetica', 'bold');
          pdf.text('Daily Itinerary', 10, yPosition);
          pdf.setFont('helvetica', 'normal');
        yPosition += 10;
        
        pdfData.itinerary.days.forEach(day => {
          if (yPosition > pdf.internal.pageSize.getHeight() - 40) {
            pdf.addPage();
            yPosition = 20;
          }
          
          pdf.setFontSize(12);
          pdf.setFont('helvetica', 'bold');
          pdf.text(`Day ${day.day}: ${day.title}`, 10, yPosition);
          pdf.setFont('helvetica', 'normal');
          yPosition += 5;
          
          pdf.setFontSize(10);
          pdf.text(`Date: ${day.date} | Location: ${day.destination}`, 10, yPosition);
          yPosition += 10;
          
          day.activities.forEach(activity => {
            if (yPosition > pdf.internal.pageSize.getHeight() - 50) {
              pdf.addPage();
              yPosition = 20;
            }
            
            pdf.setFontSize(11);
            pdf.setFont('helvetica', 'bold');
            const splitName = pdf.splitTextToSize(`${activity.time} - ${activity.name}`, pdf.internal.pageSize.getWidth() - 20);
            pdf.text(splitName, 10, yPosition);
            yPosition += splitName.length * 5;
            
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(10);
            const splitDesc = pdf.splitTextToSize(activity.description, pdf.internal.pageSize.getWidth() - 20);
            pdf.text(splitDesc, 10, yPosition);
            yPosition += (splitDesc.length * 5);
            
            const splitDetails = pdf.splitTextToSize(`Location: ${activity.location} | Duration: ${activity.duration} | Cost: ${activity.cost}`, pdf.internal.pageSize.getWidth() - 20);
            pdf.text(splitDetails, 10, yPosition);
            yPosition += splitDetails.length * 5;
            
            if (activity.tips) {
              const splitTips = pdf.splitTextToSize(`Tip: ${activity.tips}`, pdf.internal.pageSize.getWidth() - 20);
              pdf.text(splitTips, 10, yPosition);
              yPosition += (splitTips.length * 5);
            }
            
            yPosition += 5;
          });
          
          yPosition += 5;
        });
        
        
        if (yPosition > pdf.internal.pageSize.getHeight() - 80) {
          pdf.addPage();
          yPosition = 20;
        } else {
          yPosition += 10;
        }
        
        pdf.setFontSize(14);
        pdf.setFont('helvetica', 'bold');
          pdf.text('Budget Summary', 10, yPosition);
          pdf.setFont('helvetica', 'normal');
        yPosition += 10;
        
        pdf.setFontSize(11);
        pdf.text(`Total Estimated Cost: ${pdfData.budget?.total || "Not available"}`, 10, yPosition);
        yPosition += 5;
        pdf.text(`Daily Average: ${pdfData.budget?.dailyAverage || "N/A"}`, 10, yPosition);
        yPosition += 10;
        
        pdf.text('Breakdown:', 10, yPosition);
        yPosition += 5;
        
        pdf.setFontSize(10);
        pdf.text(`• Accommodation: ${pdfData.budget?.breakdown?.accommodation || 'N/A'}`, 15, yPosition);
        yPosition += 5;
        pdf.text(`• Food: ${pdfData.budget?.breakdown?.food || 'N/A'}`, 15, yPosition);
        yPosition += 5;
        pdf.text(`• Activities: ${pdfData.budget?.breakdown?.activities || 'N/A'}`, 15, yPosition);
        yPosition += 5;
        pdf.text(`• Transport: ${pdfData.budget?.breakdown?.transport || 'N/A'}`, 15, yPosition);
        yPosition += 5;
        pdf.text(`• Extras: ${pdfData.budget?.breakdown?.extras || 'N/A'}`, 15, yPosition);
        
      } else if (typeof itinerary === 'string') {
        const splitContent = pdf.splitTextToSize(toPdfText(itinerary), pdf.internal.pageSize.getWidth() - 20);
        pdf.text(splitContent, 10, 45);
      }
      
      
      const totalPages = pdf.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        pdf.setPage(i);
        pdf.setFontSize(8);
        pdf.setTextColor(150, 150, 150);
        pdf.text(`${pdfDestination} Travel Itinerary - Page ${i} of ${totalPages}`, pdf.internal.pageSize.getWidth() / 2, pdf.internal.pageSize.getHeight() - 10, { align: 'center' });
      }
      
      pdf.save(`${destination.replace(/\s+/g, '-').toLowerCase()}-itinerary.pdf`);
    } catch (error) {
      console.error('Error generating PDF itinerary:', error);
      alert('Failed to generate PDF. Please try again.');
    } finally {
      setIsDownloading(false);
      setIsGeneratingPDF(false);
    }
  };

  const getTabStyle = (tabName: string) => 
    `px-6 py-3.5 text-sm font-semibold transition-all duration-200 relative flex items-center whitespace-nowrap ${
      activeTab === tabName 
        ? 'bg-white dark:bg-night-card text-teal-600 dark:text-teal-400 border-b-2 border-teal-600 dark:border-teal-400 -mb-px z-10' 
        : 'text-slate-600 dark:text-night-muted hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/50 dark:hover:bg-night-line'
    }`;

  if (!data) {
    return (
      <div className="glass-card rounded-2xl overflow-hidden border border-slate-200 dark:border-night-line">
        <div className="bg-gradient-to-r from-teal-600 to-cyan-600 p-6 text-white">
          <h2 className="text-2xl font-bold flex items-center">
            <Plane className="w-6 h-6 mr-3" />
            {destination}
          </h2>
          <p className="text-teal-100 mt-1">
            {formatDate(startDate)} - {formatDate(endDate)}
          </p>
        </div>
        <div className="p-6">
          <div className="prose prose-teal dark:prose-invert max-w-none">
            <ReactMarkdown>{typeof itinerary === 'string' ? itinerary : ''}</ReactMarkdown>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="glass-card rounded-2xl shadow-xl overflow-hidden border border-slate-200 dark:border-night-line">
      
      <div className="relative h-64 bg-gradient-to-r from-teal-700 via-cyan-700 to-blue-700 overflow-hidden">
        {data.destinations[0] && images[data.destinations[0].name]?.heroImage && !loadingImages && (
          <>
            <div className="absolute inset-0">
              <img
                src={optimizeImageUrl(images[data.destinations[0].name].heroImage, 1200, 300)}
                alt={data.destinations[0].name}
                className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
              />
            </div>
            
            <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/40 to-transparent"></div>
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent"></div>
            <div className="absolute inset-0 bg-gradient-to-br from-teal-900/30 to-blue-900/30"></div>
          </>
        )}
        <div className="relative z-10 p-6 text-white h-full flex flex-col justify-end">
          <div className="flex flex-col sm:flex-row justify-between sm:items-end gap-4">
            <div>
              <h2 className="text-3xl font-bold mb-2 flex items-center">
                <Plane className="w-8 h-8 mr-3 text-teal-300" />
                {destination}
              </h2>
              <p className="text-white/90 text-sm sm:text-base mb-2">
                {formatDate(startDate)} - {formatDate(endDate)}
              </p>
              <div className="flex items-center gap-4 text-xs sm:text-sm text-white/80">
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 dark:bg-black/60 backdrop-blur-md">
                  <Calendar className="w-3.5 h-3.5" />
                  {data.itinerary.days.length} {data.itinerary.days.length === 1 ? 'day' : 'days'}
                </span>
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 dark:bg-black/60 backdrop-blur-md">
                  <MapPin className="w-3.5 h-3.5" />
                  {data.destinations.length} {data.destinations.length === 1 ? 'destination' : 'destinations'}
                </span>
              </div>
            </div>
            <div>
              <div className="relative">
                <button
                  onClick={downloadItinerary}
                  disabled={isDownloading}
                  className="bg-white/20 dark:bg-black/60 hover:bg-white/30 dark:hover:bg-black/80 text-white px-5 py-2.5 rounded-xl transition-all duration-200 flex items-center text-sm font-semibold disabled:opacity-50 backdrop-blur-md shadow-md hover:scale-105"
                >
                  {isDownloading ? (
                    <>
                      <div className="animate-spin w-4 h-4 mr-2 border-2 border-white/30 border-t-white rounded-full"></div>
                      {isGeneratingPDF ? 'Generating PDF...' : 'Downloading...'}
                    </>
                  ) : (
                    <>
                      <FileText className="w-4 h-4 mr-2" />
                      Download PDF
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      
      <div className="border-b border-slate-200 dark:border-night-line bg-slate-50/70 dark:bg-night-field">
        <nav className="flex overflow-x-auto px-4 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {[
            { id: 'overview', label: 'Trip Overview', icon: Star },
            { id: 'daily-plan', label: 'Daily Plan', icon: Calendar },
            ...(wantsFlightBooking ? [{ id: 'transport', label: 'Getting There', icon: Navigation }] : []),
            ...(wantsHotelRecommendations ? [{ id: 'accommodation', label: 'Where to Stay', icon: BedDouble }] : []),
            { id: 'budget', label: 'Budget', icon: Wallet },
            { id: 'booking', label: 'Book Now', icon: Ticket }
          ].map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={getTabStyle(tab.id)}
              >
                <Icon className="w-4 h-4 mr-2" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      
      <div className="p-6">
        {activeTab === 'overview' && (
          <div className="space-y-8">
            
            <div className="bg-teal-50/70 dark:bg-teal-400/10 p-6 rounded-xl border border-teal-200 dark:border-teal-400/25">
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white mb-4">About this trip</h3>
              <p className="text-slate-700 dark:text-night-soft text-lg leading-relaxed">{data.overview}</p>
            </div>

            
            {data.tripHighlights && data.tripHighlights.length > 0 && (
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center">
                  <Star className="w-5 h-5 mr-2 text-teal-600 dark:text-teal-400" />
                  Trip Highlights
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {data.tripHighlights.map((highlight, index) => (
                    <div key={index} className="bg-white dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow">
                      <h4 className="text-lg font-bold text-slate-900 dark:text-white mb-3">{highlight.name}</h4>
                      <p className="text-slate-600 dark:text-night-muted">{highlight.description}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            
            {data.culturalTips && (
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center">
                  <Globe className="w-5 h-5 mr-2 text-teal-600 dark:text-teal-400" />
                  Cultural Insights
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl p-6">
                    <h4 className="font-bold text-slate-900 dark:text-white mb-3 flex items-center">
                      
                      Etiquette & Customs
                    </h4>
                    <ul className="space-y-2">
                      {[...data.culturalTips.etiquette, ...data.culturalTips.customs].map((tip, i) => (
                        <li key={i} className="text-slate-600 dark:text-night-muted text-sm flex items-start">
                          <span className="w-2 h-2 bg-teal-500 rounded-full shrink-0 mr-3 mt-2"></span>
                          {tip}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="bg-white dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl p-6">
                    <h4 className="font-bold text-slate-900 dark:text-white mb-3 flex items-center">
                      
                      Language & Safety
                    </h4>
                    <ul className="space-y-2">
                      {[...data.culturalTips.language, ...data.culturalTips.safety].map((tip, i) => (
                        <li key={i} className="text-slate-600 dark:text-night-muted text-sm flex items-start">
                          <span className="w-2 h-2 bg-teal-500 rounded-full shrink-0 mr-3 mt-2"></span>
                          {tip}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            
            <div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center">
                <MapPin className="w-5 h-5 mr-2 text-teal-600 dark:text-teal-400" />
                Your Destinations
              </h3>
              <div className={`grid grid-cols-1 ${data.destinations.length > 1 ? 'md:grid-cols-2' : ''} gap-6`}>
                {data.destinations.map((dest, index) => (
                  <div key={index} className="bg-white dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow">
                    {images[dest.name]?.heroImage && !loadingImages && (
                      <div className="h-48 overflow-hidden">
                        <img
                          src={optimizeImageUrl(images[dest.name].heroImage, 600, 200)}
                          alt={dest.name}
                          className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                        />
                      </div>
                    )}
                    <div className="p-6">
                      <h4 className="text-xl font-bold text-slate-900 dark:text-white mb-2">{dest.name}</h4>
                      <p className="text-slate-600 dark:text-night-muted mb-4">{dest.description}</p>
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div>
                          <span className="block text-slate-500 dark:text-night-muted">Duration</span>
                          <span className="text-slate-900 dark:text-white">{dest.duration} days</span>
                        </div>
                        <div>
                          <span className="block text-slate-500 dark:text-night-muted">Best Time</span>
                          <span className="text-slate-900 dark:text-white">{dest.bestTimeToVisit}</span>
                        </div>
                        <div>
                          <span className="block text-slate-500 dark:text-night-muted">Currency</span>
                          <span className="text-slate-900 dark:text-white">{dest.localCurrency}</span>
                        </div>
                        <div>
                          <span className="block text-slate-500 dark:text-night-muted">Languages</span>
                          <span className="text-slate-900 dark:text-white">{dest.languages}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'daily-plan' && (
          <div>
            <div className="flex gap-2 overflow-x-auto pb-2 mb-6" role="group" aria-label="Choose a day">
              {data.itinerary.days.map((day) => (
                <button
                  key={day.day}
                  onClick={() => setActiveDay(day.day)}
                  aria-pressed={activeDay === day.day}
                  className={`px-4 py-2 rounded-full text-sm font-medium border whitespace-nowrap transition-colors ${
                    activeDay === day.day
                      ? 'bg-teal-600 dark:bg-teal-700 border-teal-600 text-white'
                      : 'border-slate-200 dark:border-night-line text-slate-600 dark:text-night-soft hover:border-teal-400'
                  }`}
                >
                  Day {day.day}
                </button>
              ))}
            </div>

            {data.itinerary.days
              .filter(day => day.day === activeDay)
              .map((day) => (
                <div key={day.day}>
                  <h3 className="text-2xl font-bold text-slate-900 dark:text-white">{day.title}</h3>
                  <p className="mt-1 mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-night-muted">
                    <span className="flex items-center gap-1.5"><Calendar className="w-4 h-4" />{formatDate(day.date)}</span>
                    <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4" />{day.destination}</span>
                  </p>

                  <ol className="relative ml-2 border-l-2 border-teal-200 dark:border-teal-400/25 space-y-6">
                    {day.activities.map((activity, index) => (
                      <li key={index} className="relative pl-6">
                        <span className="absolute -left-[9px] top-1 w-4 h-4 rounded-full bg-teal-600 ring-4 ring-white dark:ring-night-card" />
                        <p className="mb-2 text-sm font-semibold text-teal-700 dark:text-teal-400">{activity.time}</p>
                        <div className="flex flex-col sm:flex-row gap-4 p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-night-line bg-white dark:bg-night-inner">
                          <div className="flex-1 min-w-0">
                            <h4 className="text-lg font-semibold text-slate-900 dark:text-white">{activity.name}</h4>
                            {activity.location && (
                              <p className="mt-0.5 flex items-start gap-1 text-sm text-slate-500 dark:text-night-muted">
                                <MapPin className="w-4 h-4 mt-0.5 shrink-0" />
                                {activity.location}
                              </p>
                            )}
                            <p className="mt-3 text-slate-700 dark:text-night-soft">{activity.description}</p>
                            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600 dark:text-night-muted">
                              {activity.duration && <span className="flex items-center gap-1.5"><Clock className="w-4 h-4" />{activity.duration}</span>}
                              {activity.cost && <span className="flex items-center gap-1.5"><Wallet className="w-4 h-4" />{activity.cost}</span>}
                              {activity.bookingRequired && <span className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300"><Ticket className="w-4 h-4" />Book ahead</span>}
                            </div>
                            {activity.tips && (
                              <p className="mt-4 flex items-start gap-2 p-3 rounded-lg text-sm bg-amber-50 dark:bg-night-field text-amber-900 dark:text-night-soft">
                                <Lightbulb className="w-4 h-4 mt-0.5 shrink-0 dark:text-amber-300" />
                                {activity.tips}
                              </p>
                            )}
                          </div>
                          {/* No match on Unsplash returns a stock landscape, which would be misleading here. */}
                          {images[day.destination]?.activityImages[activity.name] && !images[day.destination].activityImages[activity.name]!.id.startsWith('fallback-') && !loadingImages && (
                            <img
                              src={optimizeImageUrl(images[day.destination].activityImages[activity.name]!, 320, 240)}
                              alt=""
                              className="order-first sm:order-none w-full h-40 sm:w-36 sm:h-28 rounded-xl object-cover shrink-0"
                            />
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
          </div>
        )}

        {activeTab === 'transport' && wantsFlightBooking && data?.transport && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center">
              <Navigation className="w-6 h-6 mr-3 text-teal-700 dark:text-teal-400" />
              Getting There & Around
            </h2>
            
            
            {data.transport.gettingThere?.flights && data.transport.gettingThere.flights.length > 0 && (
              <div className="bg-slate-50 dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl p-6">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center">
                  <Plane className="w-5 h-5 mr-2" />
                  Flight Options
                </h3>
                <div className="space-y-4">
                  {data.transport.gettingThere.flights.map((flight, index) => (
                    <div key={index} className="bg-white dark:bg-night-card rounded-lg p-4 border border-slate-200 dark:border-night-line">
                      <div className="flex justify-between items-start mb-3">
                        <div>
                          <h4 className="font-bold text-slate-900 dark:text-white">{flight.from} → {flight.to}</h4>
                          <p className="text-sm text-slate-600 dark:text-night-muted">Airlines: {flight.airlines.join(', ')}</p>
                        </div>
                        {flight.estimatedCost && (
                          <span className="bg-teal-50 dark:bg-teal-400/10 text-teal-700 dark:text-teal-300 px-3 py-1 rounded-full text-sm font-medium">
                            {flight.estimatedCost}
                          </span>
                        )}
                      </div>
                      
                      {flight.options && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                          {flight.options.map((option, optionIndex) => (
                            <div key={optionIndex} className="bg-slate-50 dark:bg-night-inner rounded-lg p-4">
                              <h5 className="font-semibold text-slate-900 dark:text-white mb-2">{option.class}</h5>
                              <div className="space-y-1 text-sm text-slate-700 dark:text-night-soft">
                                <div className="flex justify-between">
                                  <span>Cost:</span>
                                  <span className="font-medium text-right">{option.estimatedCost}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span>Duration:</span>
                                  <span>{option.duration}</span>
                                </div>
                              </div>
                              <div className="mt-3">
                                <div className="text-xs text-teal-700 dark:text-teal-400 mb-1">Pros:</div>
                                <ul className="text-xs text-slate-600 dark:text-night-muted space-y-1">
                                  {option.pros.map((pro, proIndex) => (
                                    <li key={proIndex} className="flex items-start">
                                      <span className="text-teal-700 dark:text-teal-400 mr-1">•</span>
                                      {pro}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      
                      {flight.bookingTips && (
                        <div className="mt-4 bg-amber-50 dark:bg-night-field p-3 rounded-lg">
                          <p className="text-amber-900 dark:text-night-soft text-sm">
                            <span className="font-semibold">Booking Tips:</span> {flight.bookingTips}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            
            {data.transport.localTransport && data.transport.localTransport.length > 0 && (
              <div className="bg-slate-50 dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl p-6">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4">
                  Local Transportation
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.transport.localTransport.map((transport, index) => (
                    <div key={index} className="bg-white dark:bg-night-card rounded-lg p-4 border border-slate-200 dark:border-night-line">
                      <h4 className="font-bold text-slate-900 dark:text-white mb-3">{transport.destination}</h4>
                      <div className="space-y-3">
                        {transport.options.map((option, optionIndex) => (
                          <div key={optionIndex} className="bg-slate-50 dark:bg-night-inner rounded-lg p-3">
                            <div className="flex justify-between items-start mb-2">
                              <span className="font-medium text-slate-900 dark:text-white">{option.type}</span>
                              <span className="text-teal-700 dark:text-teal-400 font-medium">{option.cost}</span>
                            </div>
                            <p className="text-sm text-slate-600 dark:text-night-muted mb-2">{option.description}</p>
                            {option.apps && (
                              <p className="text-xs text-teal-700 dark:text-teal-400">
                                Recommended app: {option.apps}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        
        {activeTab === 'accommodation' && wantsHotelRecommendations && data?.accommodation?.recommendations && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center">
              <BedDouble className="w-6 h-6 mr-3 text-teal-700 dark:text-teal-400" />
              Where to Stay
            </h2>
            
            <div className="space-y-6">
              {data.accommodation.recommendations.map((rec, index) => (
                <div key={index} className="bg-slate-50 dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl p-6">
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4">{rec.destination}</h3>
                  
                  {rec.options ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {rec.options.map((option, optionIndex) => (
                        <div key={optionIndex} className="bg-white dark:bg-night-card border border-slate-200 dark:border-night-line rounded-lg p-4">
                          <div className="flex justify-between items-start mb-3">
                            <h4 className="font-bold text-slate-900 dark:text-white">{option.name}</h4>
                            {option.rating && (
                              <span className="bg-amber-100 dark:bg-night-field text-amber-800 dark:text-amber-200 px-2 py-1 rounded-full text-xs font-medium">
                                {option.rating}
                              </span>
                            )}
                          </div>
                          
                          <div className="space-y-2 text-sm mb-4">
                            <div className="flex justify-between gap-3 text-slate-700 dark:text-night-soft">
                              <span className="text-slate-500 dark:text-night-muted">Type:</span>
                              <span className="font-medium text-right">{option.type}</span>
                            </div>
                            <div className="flex justify-between gap-3 text-slate-700 dark:text-night-soft">
                              <span className="text-slate-500 dark:text-night-muted">Price:</span>
                              <span className="font-medium text-teal-700 dark:text-teal-400">{option.priceRange}</span>
                            </div>
                            <div className="flex justify-between gap-3 text-slate-700 dark:text-night-soft">
                              <span className="text-slate-500 dark:text-night-muted">Location:</span>
                              <span className="font-medium text-right">{option.location}</span>
                            </div>
                          </div>
                          
                          <div className="space-y-3">
                            <div>
                              <div className="text-xs text-slate-600 dark:text-night-muted mb-1">Highlights:</div>
                              <div className="flex flex-wrap gap-1">
                                {option.highlights.slice(0, 3).map((highlight, hIndex) => (
                                  <span key={hIndex} className="bg-teal-50 dark:bg-teal-400/10 text-teal-700 dark:text-teal-300 px-2 py-1 rounded text-xs">
                                    {highlight}
                                  </span>
                                ))}
                              </div>
                            </div>
                            
                            <div>
                              <div className="text-xs text-teal-700 dark:text-teal-400 mb-1">Pros:</div>
                              <ul className="text-xs text-slate-600 dark:text-night-muted space-y-1">
                                {option.pros.slice(0, 2).map((pro, proIndex) => (
                                  <li key={proIndex} className="flex items-start">
                                    <span className="text-teal-700 dark:text-teal-400 mr-1">•</span>
                                    {pro}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-night-card border border-slate-200 dark:border-night-line rounded-lg p-4">
                      <h4 className="font-bold text-slate-900 dark:text-white mb-2">{rec.name}</h4>
                      <div className="grid grid-cols-2 gap-4 text-sm mb-3">
                        <div className="flex justify-between gap-3 text-slate-700 dark:text-night-soft">
                          <span className="text-slate-500 dark:text-night-muted">Type:</span>
                          <span className="font-medium">{rec.type}</span>
                        </div>
                        <div className="flex justify-between gap-3 text-slate-700 dark:text-night-soft">
                          <span className="text-slate-500 dark:text-night-muted">Price:</span>
                          <span className="font-medium text-teal-700 dark:text-teal-400">{rec.priceRange}</span>
                        </div>
                      </div>
                      {rec.highlights && (
                        <div className="flex flex-wrap gap-1">
                          {rec.highlights.map((highlight, hIndex) => (
                            <span key={hIndex} className="bg-teal-50 dark:bg-teal-400/10 text-teal-700 dark:text-teal-300 px-2 py-1 rounded text-xs">
                              {highlight}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  
                  {rec.bookingTips && (
                    <div className="mt-4 bg-amber-50 dark:bg-night-field p-3 rounded-lg">
                      <p className="text-slate-700 dark:text-night-soft text-sm">
                        <span className="font-semibold">Booking Tips:</span> {rec.bookingTips}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        
        {activeTab === 'budget' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center">
              <Wallet className="w-6 h-6 mr-3 text-teal-700 dark:text-teal-400" />
              Budget Breakdown
            </h2>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              <div className="bg-slate-50 dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl p-6">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4">Total Budget</h3>
                <div className="text-center mb-6">
                  <div className="text-4xl font-bold text-teal-700 dark:text-teal-400 mb-2">{data?.budget?.total || "Not available"}</div>
                  <div className="text-teal-700 dark:text-teal-400">Daily Average: {data?.budget?.dailyAverage || "N/A"}</div>
                </div>
                
                <div className="space-y-3">
                  {data?.budget?.breakdown && Object.entries(data.budget.breakdown).map(([category, amount]) => (
                    <div key={category} className="flex justify-between items-center">
                      <span className="font-medium text-slate-900 dark:text-white capitalize">{category}:</span>
                      <span className="text-teal-700 dark:text-teal-400 font-semibold">{amount}</span>
                    </div>
                  ))}
                </div>
              </div>
              
              
              <div className="bg-slate-50 dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl p-6">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4">Money-Saving Tips</h3>
                <ul className="space-y-3">
                  {data?.budget?.savingTips?.map((tip, index) => (
                    <li key={index} className="flex items-start">
                      <span className="w-2 h-2 bg-teal-500 rounded-full shrink-0 mr-3 mt-2"></span>
                      <span className="text-slate-700 dark:text-night-soft text-sm">{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            
            
            {data?.budget?.splurgeRecommendations && (
              <div className="bg-slate-50 dark:bg-night-inner border border-slate-200 dark:border-night-line rounded-xl p-6">
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-4">Worth the Splurge</h3>
                <ul className="space-y-3">
                  {data.budget.splurgeRecommendations.map((splurge, index) => (
                    <li key={index} className="flex items-start">
                      <span className="w-2 h-2 bg-teal-500 rounded-full shrink-0 mr-3 mt-2"></span>
                      <span className="text-slate-700 dark:text-night-soft text-sm">{splurge}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        
        {activeTab === 'booking' && (
          <div className="space-y-6">
            {data.bookingLinks ? (
              <BookingLinksDisplay 
                bookingLinks={data.bookingLinks} 
                destination={destination}
              />
            ) : (
              <div className="text-center py-12">
                
                <h3 className="text-xl font-semibold text-slate-900 dark:text-white mb-2">No booking links</h3>
                <p className="text-slate-600 dark:text-night-muted max-w-md mx-auto">
                  Roavo didn&apos;t find booking links for this trip.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
} 