import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api, downloadFile } from '../lib/api';
import Modal from './Modal';
import LoadingSpinner from './LoadingSpinner';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';
import jsPDF from 'jspdf';
import 'jspdf-autotable';

// Extend jsPDF type for autotable
declare module 'jspdf' {
  interface jsPDF {
    autoTable: (options: any) => jsPDF;
  }
}

interface ExportReportProps {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
  patientName: string;
}

interface ReportData {
  patient: string;
  startDate: string;
  endDate: string;
  events: Array<{
    scheduledDate: string;
    scheduledTime: string;
    medicationName: string;
    medicationStrength: string;
    dosage: string;
    status: string;
    adherenceStatus: string | null;
    confirmedAt: string | null;
    notes: string | null;
  }>;
}

export default function ExportReport({ isOpen, onClose, patientId, patientName }: ExportReportProps) {
  const today = new Date();
  const [dateRange, setDateRange] = useState<'week' | 'month' | 'custom'>('week');
  const [startDate, setStartDate] = useState(format(subDays(today, 7), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(today, 'yyyy-MM-dd'));
  const [exportFormat, setExportFormat] = useState<'csv' | 'pdf'>('pdf');

  const handleDateRangeChange = (range: 'week' | 'month' | 'custom') => {
    setDateRange(range);
    if (range === 'week') {
      setStartDate(format(subDays(today, 7), 'yyyy-MM-dd'));
      setEndDate(format(today, 'yyyy-MM-dd'));
    } else if (range === 'month') {
      setStartDate(format(startOfMonth(today), 'yyyy-MM-dd'));
      setEndDate(format(endOfMonth(today), 'yyyy-MM-dd'));
    }
  };

  const exportMutation = useMutation({
    mutationFn: async () => {
      if (exportFormat === 'csv') {
        // Same-origin request through the Vite proxy (the old hard-coded :3001 URL never worked)
        await downloadFile(
          `/reports/patient/${patientId}/export?startDate=${startDate}&endDate=${endDate}&format=csv`,
          `medicine-report-${startDate}-to-${endDate}.csv`
        );
      } else {
        // Get JSON data and generate PDF
        const data = await api.get<ReportData>(
          `/reports/patient/${patientId}/export?startDate=${startDate}&endDate=${endDate}&format=json`
        );
        generatePDF(data);
      }
    },
    onSuccess: () => {
      onClose();
    },
  });

  const generatePDF = (data: ReportData) => {
    const doc = new jsPDF();

    // Colors
    const primaryColor: [number, number, number] = [59, 130, 246]; // blue-500
    const headerColor: [number, number, number] = [37, 99, 235]; // blue-600

    // Header
    doc.setFillColor(...primaryColor);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(24);
    doc.setFont('helvetica', 'bold');
    doc.text('Medicine report', 20, 25);

    // Patient info section
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');
    doc.text(`Patient: ${patientName}`, 20, 55);
    doc.text(`Report Period: ${startDate} to ${endDate}`, 20, 63);
    doc.text(`Generated: ${format(new Date(), 'MMMM d, yyyy HH:mm')}`, 20, 71);

    // Calculate statistics
    const events = (data.events || []).filter(e => (e as any).status !== 'cancelled');
    const total = events.length;
    const taken = events.filter(e => e.adherenceStatus === 'taken' || e.adherenceStatus === 'taken_late').length;
    const missed = events.filter(e => e.adherenceStatus === 'missed').length;
    const skipped = events.filter(e => e.adherenceStatus === 'skipped').length;
    // Doses not due yet don't count for or against the patient
    const notYetDue = events.filter(e => !e.adherenceStatus).length;
    const due = total - notYetDue;
    const adherenceRate = due > 0 ? Math.round((taken / due) * 100) : 100;

    // Summary box
    doc.setFillColor(245, 247, 250);
    doc.roundedRect(15, 80, 180, 45, 3, 3, 'F');

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Summary', 20, 92);

    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');

    // Summary stats in two columns
    const col1X = 25;
    const col2X = 110;
    let statY = 102;

    doc.text(`Total Doses: ${total}`, col1X, statY);
    doc.text(`Taken: ${taken}`, col2X, statY);
    statY += 8;
    doc.text(`Missed: ${missed}`, col1X, statY);
    doc.text(`Skipped: ${skipped}`, col2X, statY);
    statY += 8;

    // Adherence rate with color
    doc.setFont('helvetica', 'bold');
    if (adherenceRate >= 80) {
      doc.setTextColor(34, 197, 94); // green
    } else if (adherenceRate >= 50) {
      doc.setTextColor(234, 179, 8); // yellow
    } else {
      doc.setTextColor(239, 68, 68); // red
    }
    doc.text(`Adherence Rate: ${adherenceRate}%`, col1X, statY);
    doc.setTextColor(0, 0, 0);

    // Detailed log table
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('Dose by dose', 20, 140);

    // Prepare table data
    const tableData = events.map(event => [
      event.scheduledDate,
      event.scheduledTime,
      `${event.medicationName || 'Medicine'} ${event.medicationStrength || ''}`.trim(),
      event.dosage || '',
      getStatusDisplay(event.adherenceStatus || event.status),
    ]);

    // Add table
    doc.autoTable({
      startY: 145,
      head: [['Date', 'Time', 'Medication', 'Dosage', 'Status']],
      body: tableData,
      headStyles: {
        fillColor: headerColor,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [245, 247, 250],
      },
      styles: {
        fontSize: 9,
        cellPadding: 3,
      },
      columnStyles: {
        0: { cellWidth: 25 },
        1: { cellWidth: 20 },
        2: { cellWidth: 55 },
        3: { cellWidth: 40 },
        4: { cellWidth: 30 },
      },
    });

    // Footer
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(128, 128, 128);
      doc.text(
        `FrankMed - Page ${i} of ${pageCount}`,
        doc.internal.pageSize.getWidth() / 2,
        doc.internal.pageSize.getHeight() - 10,
        { align: 'center' }
      );
    }

    // Save the PDF
    doc.save(`adherence-report-${patientName.replace(/\s+/g, '-')}-${startDate}-${endDate}.pdf`);
  };

  const getStatusDisplay = (status: string): string => {
    switch (status) {
      case 'taken':
        return 'Taken';
      case 'taken_late':
        return 'Taken late';
      case 'missed':
        return 'Missed';
      case 'skipped':
        return 'Skipped';
      case 'pending':
        return 'Not yet due';
      case 'snoozed':
        return 'Snoozed';
      default:
        return status || '-';
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Download a report">
      <div className="space-y-4">
        {/* Date Range Selection */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Date Range
          </label>
          <div className="flex gap-2">
            {[
              { value: 'week', label: 'Last 7 days' },
              { value: 'month', label: 'This month' },
              { value: 'custom', label: 'Pick dates' },
            ].map((option) => (
              <button
                key={option.value}
                onClick={() => handleDateRangeChange(option.value as any)}
                className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
                  dateRange === option.value
                    ? 'bg-primary-100 text-primary-700 border-2 border-primary-500'
                    : 'bg-gray-100 text-gray-700 border-2 border-transparent hover:bg-gray-200'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Date Inputs */}
        {dateRange === 'custom' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                max={endDate}
                className="input"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                End Date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                min={startDate}
                max={format(today, 'yyyy-MM-dd')}
                className="input"
              />
            </div>
          </div>
        )}

        {/* Format Selection */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Export Format
          </label>
          <div className="flex gap-2">
            <button
              onClick={() => setExportFormat('pdf')}
              className={`flex-1 py-3 px-4 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
                exportFormat === 'pdf'
                  ? 'bg-red-100 text-red-700 border-2 border-red-500'
                  : 'bg-gray-100 text-gray-700 border-2 border-transparent hover:bg-gray-200'
              }`}
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                <path d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z" />
              </svg>
              PDF
            </button>
            <button
              onClick={() => setExportFormat('csv')}
              className={`flex-1 py-3 px-4 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 ${
                exportFormat === 'csv'
                  ? 'bg-primary-50 text-primary-700 border-2 border-primary-600'
                  : 'bg-gray-100 text-gray-700 border-2 border-transparent hover:bg-gray-200'
              }`}
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clipRule="evenodd" />
              </svg>
              CSV
            </button>
          </div>
        </div>

        {exportMutation.isError && (
          <p role="alert" className="bg-red-50 text-red-700 rounded-xl px-3 py-2">
            {(exportMutation.error as Error).message || "The report couldn't be created. Please try again."}
          </p>
        )}

        {/* Export Button */}
        <div className="flex gap-3 pt-2">
          <button
            onClick={onClose}
            className="btn btn-secondary flex-1"
          >
            Cancel
          </button>
          <button
            onClick={() => exportMutation.mutate()}
            disabled={exportMutation.isPending}
            className="btn btn-primary flex-1"
          >
            {exportMutation.isPending ? (
              <LoadingSpinner size="sm" />
            ) : (
              `Export ${exportFormat.toUpperCase()}`
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
}
