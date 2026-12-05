# FrankMed design notes

This is the original plan. The code has drifted from it in a few places:
the database is SQLite (through libsql), there's no password reset or SMS
yet, email is only logged, and doses are generated every hour rather than
once at 00:05. The look was redone in December 2026 (green instead of
blue, line icons instead of emoji, a pill-box progress strip). The README
describes how things work and look today.

## 1. Overview

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT LAYER                                        │
├─────────────────────┬─────────────────────┬─────────────────────────────────────┤
│   Patient (Frank)   │     Caregiver       │         Doctor/Pharmacist           │
│   Mobile Browser    │   Mobile/Desktop    │         Desktop Browser             │
│   (PWA)             │   Browser           │                                     │
└─────────┬───────────┴──────────┬──────────┴─────────────────┬───────────────────┘
          │                      │                            │
          │              HTTPS (REST API)                     │
          └──────────────────────┼────────────────────────────┘
                                 ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              API GATEWAY / WEB SERVER                            │
│                         (Authentication + Rate Limiting)                         │
└─────────────────────────────────────────────────────────────────────────────────┘
                                 │
          ┌──────────────────────┼──────────────────────┐
          ▼                      ▼                      ▼
┌─────────────────┐   ┌─────────────────────┐   ┌─────────────────────┐
│  AUTH SERVICE   │   │   CORE APP SERVICE  │   │ NOTIFICATION SERVICE│
│                 │   │                     │   │                     │
│ - Login/Logout  │   │ - Patients          │   │ - Web Push          │
│ - JWT Tokens    │   │ - Prescriptions     │   │ - Email (SMTP)      │
│ - Role Check    │   │ - Schedules         │   │ - SMS (optional)    │
│ - Password Reset│   │ - Adherence Logs    │   │ - Queue Processing  │
└────────┬────────┘   │ - Reports           │   └──────────┬──────────┘
         │            └──────────┬──────────┘              │
         │                       │                         │
         └───────────────────────┼─────────────────────────┘
                                 ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                           BACKGROUND JOB SCHEDULER                               │
│                                                                                  │
│  ┌──────────────────┐  ┌────────────────────┐  ┌────────────────────────────┐   │
│  │ Dose Event       │  │ Reminder Sender    │  │ Missed Dose Detector       │   │
│  │ Generator        │  │ (on-time alerts)   │  │ (grace period check)       │   │
│  │ (daily at 00:05) │  │ (every minute)     │  │ (every 5 min)              │   │
│  └──────────────────┘  └────────────────────┘  └────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              DATABASE (PostgreSQL)                               │
│                                                                                  │
│  users | patients | caregiver_links | prescriptions | medications               │
│  dose_schedules | dose_events | adherence_logs | notification_queue             │
└─────────────────────────────────────────────────────────────────────────────────┘
                                 │
                                 ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                         EXTERNAL SERVICES                                        │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────────────────────┐  │
│  │ Web Push (VAPID)│  │ Email (SMTP)    │  │ SMS Provider (optional)        │  │
│  │ (browser native)│  │ (SendGrid/SES)  │  │ (Twilio/Vonage)                │  │
│  └─────────────────┘  └─────────────────┘  └─────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────────┘
```

## 2. What each role can do

### Doctor/Pharmacist Features
- Login with clinical credentials
- View assigned patients
- Create/edit/discontinue prescriptions
- Set medication schedules
- Configure grace periods
- View patient adherence summaries
- Add clinical notes

### Patient (Frank) Features
- Simple login (email/password)
- View "Today" dashboard
- Receive push notifications
- Confirm "Taken" / Snooze / Mark "Missed"
- View medication details
- View weekly history

### Caregiver (Son) Features
- Login with caregiver account
- Receive missed-dose alerts
- View patient's "Today" status
- View adherence reports
- Export reports (CSV/PDF)
- Acknowledge alerts

## 3. Stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS + PWA
- **Backend**: Node.js + Fastify + Drizzle ORM
- **Database**: SQLite for now (planned: PostgreSQL)
- **Jobs**: node-cron
- **Notifications**: Web Push (VAPID) + Email (Resend/Nodemailer)

## 4. Folders

```
frank-med/
├── apps/
│   ├── web/                    # React PWA
│   └── api/                    # Fastify backend
├── packages/
│   └── shared/                 # Shared types, validators
├── docs/                       # Documentation
└── package.json                # Monorepo root
```
