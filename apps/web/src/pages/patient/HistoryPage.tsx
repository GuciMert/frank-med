import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth';
import { formatDate, formatTime, getStatusText, classNames } from '../../lib/utils';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import LoadingSpinner from '../../components/LoadingSpinner';
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  addMonths,
  subMonths,
  addDays,
  isSameMonth,
  isSameDay,
  isAfter,
} from 'date-fns';

export default function PatientHistoryPage() {
  const { user } = useAuthStore();
  const today = new Date();
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(format(today, 'yyyy-MM-dd'));
  const [viewMode, setViewMode] = useState<'week' | 'month'>('week');

  // Get weekly report
  const { data: weeklyData, isLoading } = useQuery({
    queryKey: ['weekly-report', user?.patientId],
    queryFn: () => api.get<any>(`/reports/patient/${user?.patientId}/weekly`),
    enabled: !!user?.patientId,
  });

  // Calendar month: one request for the whole visible grid
  const gridStart = format(startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const gridEnd = format(endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const { data: monthData } = useQuery({
    queryKey: ['weekly-report', user?.patientId, 'range', gridStart, gridEnd],
    queryFn: () => api.get<any>(`/reports/patient/${user?.patientId}/weekly?startDate=${gridStart}&endDate=${gridEnd}`),
    enabled: !!user?.patientId,
  });

  // Get daily details for selected date
  const { data: dailyData, isLoading: dailyLoading } = useQuery({
    queryKey: ['daily-report', user?.patientId, selectedDate],
    queryFn: () => api.get<any>(`/reports/patient/${user?.patientId}/daily?date=${selectedDate}`),
    enabled: !!user?.patientId && !!selectedDate,
  });

  // Generate calendar days
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });

  const calendarDays: Date[] = [];
  let day = calendarStart;
  while (day <= calendarEnd) {
    calendarDays.push(day);
    day = addDays(day, 1);
  }

  // Get adherence data for a day
  const getDayAdherence = (dateStr: string) => {
    const days = monthData?.byDay ?? weeklyData?.byDay;
    if (!days) return null;
    const day = days.find((d: any) => d.date === dateStr);
    // Days where nothing was due yet (e.g. this morning) shouldn't get a colour
    return day && day.due > 0 ? day : null;
  };

  const navigateMonth = (direction: 'prev' | 'next') => {
    setCurrentMonth(direction === 'prev' ? subMonths(currentMonth, 1) : addMonths(currentMonth, 1));
  };

  const goToToday = () => {
    setCurrentMonth(today);
    setSelectedDate(format(today, 'yyyy-MM-dd'));
  };

  const handleDayClick = (date: Date) => {
    // Allow clicking on past dates and today
    if (!isAfter(date, today)) {
      setSelectedDate(format(date, 'yyyy-MM-dd'));
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <h1 className="text-2xl font-semibold text-gray-900">{viewMode === 'week' ? 'My week' : 'My month'}</h1>
        <div className="inline-flex gap-1 p-1 rounded-lg border border-gray-300 bg-white">
          <button
            onClick={() => setViewMode('week')}
            aria-pressed={viewMode === 'week'}
            className={classNames(
              'px-4 min-h-[44px] rounded-md text-base font-medium transition-colors',
              viewMode === 'week' ? 'bg-primary-50 text-primary-800' : 'text-gray-700 hover:bg-gray-100'
            )}
          >
            Week
          </button>
          <button
            onClick={() => setViewMode('month')}
            aria-pressed={viewMode === 'month'}
            className={classNames(
              'px-4 min-h-[44px] rounded-md text-base font-medium transition-colors',
              viewMode === 'month' ? 'bg-primary-50 text-primary-800' : 'text-gray-700 hover:bg-gray-100'
            )}
          >
            Month
          </button>
        </div>
      </div>

      {/* Week Summary */}
      {weeklyData && (
        <div className="card mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-2">This week so far</h2>
          <p className="text-2xl font-semibold text-gray-900">
            You took {weeklyData.taken + weeklyData.takenLate} of {weeklyData.total - (weeklyData.pending ?? 0)} doses
          </p>
          <p className="text-gray-600 mt-1">
            {weeklyData.missed === 0
              ? 'None missed. Well done.'
              : weeklyData.missed === 1
                ? '1 was missed.'
                : `${weeklyData.missed} were missed.`}
          </p>
        </div>
      )}

      {/* Calendar View */}
      <div className="card mb-6">
        {viewMode === 'month' ? (
          <>
            {/* Month Navigation */}
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => navigateMonth('prev')}
                className="p-3 rounded-lg hover:bg-gray-100"
                aria-label="Previous month"
              >
                <ChevronLeft size={24} strokeWidth={1.75} className="text-gray-700" aria-hidden="true" />
              </button>
              <div className="text-center">
                <h2 className="text-lg font-semibold text-gray-900">
                  {format(currentMonth, 'MMMM yyyy')}
                </h2>
                {!isSameMonth(currentMonth, today) && (
                  <button
                    onClick={goToToday}
                    className="text-sm text-primary-700 hover:text-primary-800 underline"
                  >
                    Back to today
                  </button>
                )}
              </div>
              <button
                onClick={() => navigateMonth('next')}
                className="p-3 rounded-lg hover:bg-gray-100 disabled:opacity-30"
                disabled={isSameMonth(currentMonth, today)}
                aria-label="Next month"
              >
                <ChevronRight size={24} strokeWidth={1.75} className="text-gray-700" aria-hidden="true" />
              </button>
            </div>

            {/* Day Headers */}
            <div className="grid grid-cols-7 gap-1 mb-2">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((dayName) => (
                <div key={dayName} className="text-center text-sm text-gray-600 py-1">
                  {dayName}
                </div>
              ))}
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((day, index) => {
                const dateStr = format(day, 'yyyy-MM-dd');
                const adherence = getDayAdherence(dateStr);
                const isSelected = selectedDate === dateStr;
                const isCurrentMonth = isSameMonth(day, currentMonth);
                const isToday = isSameDay(day, today);
                const isFuture = isAfter(day, today);
                const rate = adherence ? adherence.adherenceRate : null;

                return (
                  <button
                    key={index}
                    onClick={() => handleDayClick(day)}
                    disabled={isFuture || !isCurrentMonth}
                    className={classNames(
                      'flex items-center justify-center min-h-[52px] rounded-xl border-2 transition-colors',
                      compartmentStyle(!isFuture && isCurrentMonth ? rate : null),
                      isSelected && 'ring-2 ring-gray-900 ring-offset-2',
                      !isCurrentMonth && 'opacity-30',
                      isFuture && isCurrentMonth && 'opacity-50'
                    )}
                  >
                    <span className={classNames(
                      'text-sm',
                      isToday ? 'font-semibold underline underline-offset-4' : 'font-medium',
                      isCurrentMonth ? 'text-gray-900' : 'text-gray-500'
                    )}>
                      {format(day, 'd')}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          /* Week View */
          <>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              {format(startOfWeek(today, { weekStartsOn: 1 }), 'd MMM')} – {format(endOfWeek(today, { weekStartsOn: 1 }), 'd MMM')}
            </h2>
            {/* Day names above, so they never squeeze into the compartments */}
            <div className="grid grid-cols-7 gap-1.5 mb-2">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((dayName) => (
                <div key={dayName} className="text-center text-sm text-gray-600">{dayName}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 7 }, (_, i) => {
                const weekStart = startOfWeek(today, { weekStartsOn: 1 });
                const day = addDays(weekStart, i);
                const dateStr = format(day, 'yyyy-MM-dd');
                const adherence = getDayAdherence(dateStr);
                const isSelected = selectedDate === dateStr;
                const isToday = isSameDay(day, today);
                const isFuture = isAfter(day, today);
                const rate = adherence ? adherence.adherenceRate : null;

                return (
                  <button
                    key={dateStr}
                    onClick={() => !isFuture && setSelectedDate(dateStr)}
                    disabled={isFuture}
                    aria-label={format(day, 'EEEE d MMMM')}
                    className={classNames(
                      'flex items-center justify-center min-h-[52px] rounded-xl border-2 transition-colors',
                      compartmentStyle(isFuture ? null : rate),
                      isSelected && 'ring-2 ring-gray-900 ring-offset-2',
                      isFuture && 'opacity-50'
                    )}
                  >
                    <span className={classNames(
                      'text-lg text-gray-900',
                      isToday ? 'font-semibold underline underline-offset-4' : 'font-medium'
                    )}>
                      {format(day, 'd')}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* Legend */}
        <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 mt-4 text-sm text-gray-700">
          <div className="flex items-center gap-2">
            <div className={classNames('w-4 h-4 rounded border-2', compartmentStyle(100))} />
            <span>Most taken</span>
          </div>
          <div className="flex items-center gap-2">
            <div className={classNames('w-4 h-4 rounded border-2', compartmentStyle(60))} />
            <span>Some missed</span>
          </div>
          <div className="flex items-center gap-2">
            <div className={classNames('w-4 h-4 rounded border-2', compartmentStyle(0))} />
            <span>Many missed</span>
          </div>
        </div>
      </div>

      {/* Daily Details */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          {formatDate(selectedDate, 'EEEE d MMMM yyyy')}
        </h2>

        {dailyLoading ? (
          <div className="flex justify-center py-8">
            <LoadingSpinner size="md" />
          </div>
        ) : dailyData?.events?.length === 0 ? (
          <p className="text-gray-500 text-center py-4">
            No medicines on this day
          </p>
        ) : (
          <div className="space-y-3">
            {dailyData?.events?.map((event: any) => (
              <div
                key={event.id}
                className="flex items-center justify-between gap-3 p-3 rounded-xl border border-gray-200"
              >
                <div>
                  <p className="font-medium text-gray-900">
                    {event.medicationName || 'Medicine'}
                  </p>
                  <p className="text-sm text-gray-500">
                    {formatTime(event.scheduledTime)} · {event.dosage}
                  </p>
                </div>
                <span
                  className={classNames(
                    'badge',
                    event.adherenceStatus === 'taken' && 'badge-completed',
                    event.adherenceStatus === 'taken_late' && 'badge-snoozed',
                    event.adherenceStatus === 'missed' && 'badge-missed',
                    event.adherenceStatus === 'skipped' && 'bg-gray-100 text-gray-800',
                    !event.adherenceStatus && 'badge-pending'
                  )}
                >
                  {getStatusText(event.adherenceStatus || event.status)}
                </span>
              </div>
            ))}
          </div>
        )}

        {dailyData && dailyData.total > 0 && dailyData.total - dailyData.pending > 0 && (
          <div className="mt-4 pt-4 border-t border-gray-200 text-gray-700">
            Taken {dailyData.taken + dailyData.takenLate} of {dailyData.total - dailyData.pending} that were due
          </div>
        )}
      </div>
    </div>
  );
}

// A calendar day drawn like a pill-box compartment: filled when most doses were taken
function compartmentStyle(rate: number | null) {
  if (rate === null) return 'bg-white border-gray-200 hover:bg-gray-100';
  if (rate >= 80) return 'bg-primary-50 border-primary-600';
  if (rate >= 50) return 'bg-white border-amber-600';
  return 'bg-white border-red-700';
}
