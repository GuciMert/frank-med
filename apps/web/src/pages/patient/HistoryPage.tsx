import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAuthStore } from '../../stores/auth';
import { formatDate, formatTime, getStatusText, classNames } from '../../lib/utils';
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
  const [viewMode, setViewMode] = useState<'week' | 'month'>('month');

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
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{viewMode === 'week' ? 'My week' : 'My month'}</h1>
        <div className="flex gap-2">
          <button
            onClick={() => setViewMode('week')}
            className={classNames(
              'px-4 min-h-touch rounded-lg text-base font-medium transition-colors',
              viewMode === 'week' ? 'bg-primary-100 text-primary-700' : 'text-gray-600 hover:bg-gray-100'
            )}
          >
            Week
          </button>
          <button
            onClick={() => setViewMode('month')}
            className={classNames(
              'px-4 min-h-touch rounded-lg text-base font-medium transition-colors',
              viewMode === 'month' ? 'bg-primary-100 text-primary-700' : 'text-gray-600 hover:bg-gray-100'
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
          <p className="text-2xl font-bold text-gray-900">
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
                <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <div className="text-center">
                <h2 className="text-lg font-semibold text-gray-900">
                  {format(currentMonth, 'MMMM yyyy')}
                </h2>
                {!isSameMonth(currentMonth, today) && (
                  <button
                    onClick={goToToday}
                    className="text-sm text-primary-600 hover:text-primary-700"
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
                <svg className="w-5 h-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>

            {/* Day Headers */}
            <div className="grid grid-cols-7 gap-1 mb-2">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((dayName) => (
                <div key={dayName} className="text-center text-xs text-gray-500 py-1">
                  {dayName}
                </div>
              ))}
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1">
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
                      'flex flex-col items-center py-2 rounded-lg transition-all min-h-[60px]',
                      isSelected && 'bg-primary-100 ring-2 ring-primary-500',
                      !isSelected && !isFuture && isCurrentMonth && 'hover:bg-gray-100',
                      !isCurrentMonth && 'opacity-30',
                      isFuture && isCurrentMonth && 'opacity-50',
                      isToday && !isSelected && 'bg-blue-50'
                    )}
                  >
                    <span className={classNames(
                      'text-sm font-medium',
                      isToday ? 'text-primary-600' : isCurrentMonth ? 'text-gray-900' : 'text-gray-400'
                    )}>
                      {format(day, 'd')}
                    </span>
                    {!isFuture && isCurrentMonth && rate !== null && (
                      <div
                        className={classNames(
                          'w-6 h-1.5 rounded-full mt-1',
                          rate >= 80 && 'bg-green-500',
                          rate >= 50 && rate < 80 && 'bg-yellow-500',
                          rate < 50 && 'bg-red-500'
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex justify-center gap-4 mt-4 text-xs text-gray-500">
              <div className="flex items-center gap-1">
                <div className="w-3 h-1.5 rounded-full bg-green-500" />
                <span>Most taken</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-1.5 rounded-full bg-yellow-500" />
                <span>Some missed</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-3 h-1.5 rounded-full bg-red-500" />
                <span>Many missed</span>
              </div>
            </div>
          </>
        ) : (
          /* Week View */
          <>
            <h2 className="text-lg font-semibold text-gray-900 mb-4">This week</h2>
            <div className="grid grid-cols-7 gap-1">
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
                    className={classNames(
                      'flex flex-col items-center py-2 rounded-lg transition-all',
                      isSelected && 'bg-primary-100 ring-2 ring-primary-500',
                      !isSelected && !isFuture && 'hover:bg-gray-100',
                      isFuture && 'opacity-50',
                      isToday && !isSelected && 'bg-blue-50'
                    )}
                  >
                    <span className="text-xs text-gray-500">{format(day, 'EEE')}</span>
                    <span className={classNames(
                      'text-lg font-semibold',
                      isToday ? 'text-primary-600' : 'text-gray-900'
                    )}>
                      {format(day, 'd')}
                    </span>
                    {!isFuture && rate !== null && (
                      <div
                        className={classNames(
                          'w-6 h-1 rounded-full mt-1',
                          rate >= 80 && 'bg-green-500',
                          rate >= 50 && rate < 80 && 'bg-yellow-500',
                          rate < 50 && 'bg-red-500'
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Daily Details */}
      <div className="card">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          {formatDate(selectedDate, 'EEEE, MMMM d, yyyy')}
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
                className={classNames(
                  'flex items-center justify-between p-3 rounded-xl',
                  event.adherenceStatus === 'taken' && 'bg-green-50',
                  event.adherenceStatus === 'taken_late' && 'bg-yellow-50',
                  event.adherenceStatus === 'missed' && 'bg-red-50',
                  event.adherenceStatus === 'skipped' && 'bg-gray-50',
                  !event.adherenceStatus && 'bg-gray-50'
                )}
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
          <div className="mt-4 pt-4 border-t border-gray-100 text-gray-700">
            Taken {dailyData.taken + dailyData.takenLate} of {dailyData.total - dailyData.pending} that were due
          </div>
        )}
      </div>
    </div>
  );
}
