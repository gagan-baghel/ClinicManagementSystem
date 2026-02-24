# MediFlow Current Product Audit Report (Code-Verified)

## Scope
This report is based on the current codebase implementation in:
- `app/`
- `components/`
- `app/api/`
- `services/`
- `lib/`
- `prisma/`
- `config/`

This is a **current-state** audit (what exists now), not a roadmap.

## Product Summary
MediFlow is a role-based clinic operations product with three runtime roles:
- `receptionist`
- `doctor`
- `admin`

Core operational flow:
1. Front desk registers patient.
2. Appointment is created.
3. Patient is pushed into queue.
4. Doctor starts consultation.
5. Doctor creates prescription (or completes without prescription using explicit override path).
6. Appointment moves to completed.
7. Bill is drafted/created.
8. Payment is collected and tracked.

## End-to-End Workflow (Operational)
1. User logs in at `/` and receives JWT session cookie.
2. User lands on `/dashboard`.
3. Reception/admin can create patient records from `/add-patient`.
4. Reception/admin can schedule appointments from `/appointments` (or from add-patient flow).
5. Queue handoff is managed from `/queue`:
- `Scheduled/Arrived -> InQueue` (front desk)
- `InQueue/Arrived -> InProgress` (doctor; also available to non-doctor in current role transition rules)
6. Doctor handles consultation and opens prescription flow from `/prescriptions` or from appointment actions.
7. Saving prescription auto-completes encounter and appointment; auto-creates bill draft if needed.
8. Billing is managed from `/billing` (create invoices, collect payments, append extra charges, update status).
9. Reports are viewed at `/reports`.
10. Admin settings and user/service controls are managed at `/settings` and `/users`.

## Role Access Matrix (Routes)
### Receptionist
- `/dashboard`
- `/patients`
- `/add-patient`
- `/appointments`
- `/queue`
- `/billing`

### Doctor
- `/dashboard`
- `/appointments`
- `/queue`
- `/patients`
- `/prescriptions`
- `/billing`
- `/reports`

### Admin
- `/dashboard`
- `/appointments`
- `/queue`
- `/patients`
- `/add-patient`
- `/billing`
- `/reports`
- `/settings`
- `/users`
- `/prescriptions` (allowed by route guards, not shown in admin sidebar menu)

## Receptionist Perspective (A-Z Coverage of Implemented Capabilities)
### Authentication and Session
- Sign in with email/password.
- Sign out with confirmation modal.
- Session persistence via `/api/auth/me`.

### Dashboard
- View today metrics (waiting, today appointments, pending bills).
- See waiting room list and arrivals.
- Use quick links to add patient/appointments.
- Auto-refresh and backend-status notice support.

### Patient Intake and Records
- Add patient via `/add-patient`.
- Capture demographics: name, age, gender, phone, blood group.
- Optional fields: email, address, allergies, insurance, notes (see gaps section for persistence caveat).
- Phone normalization/validation for India format.
- Duplicate prevention by phone at API level.
- View/search/filter patient directory.
- Edit patient core fields from `/patients`.
- View detailed patient profile and previous encounter history.

### Appointment Operations
- Create appointment from `/appointments`.
- Quick register patient during appointment creation (name/phone/age/gender).
- Assign doctor, date, time, reason, priority.
- Live list by selected date with status badges.
- Completed appointments can be sent to billing checkout flow.
- SSE + polling updates for appointment refresh.

### Queue and Handoff
- Queue board by date and doctor.
- See doctor availability summary (busy/available).
- Per-doctor current/next/waiting cards.
- Move appointment:
- `Scheduled/Arrived -> InQueue` (Step 1)
- `InQueue -> InProgress` (Step 2 send to doctor)
- Open patient detail directly from queue item.

### Billing
- Create new bill manually:
- Choose patient
- Add service items
- Set tax, discount, payment method, paid amount
- Collect payment on existing bill.
- Add standard extra charges.
- Add custom extra charges.
- Track `Pending`, `PartiallyPaid`, `Paid`.
- Search billing history.

## Doctor Perspective (A-Z Coverage of Implemented Capabilities)
### Authentication and Session
- Sign in, protected routing, session cookie based auth.
- Sign out with confirmation.

### Dashboard and Clinical Queue Awareness
- Doctor-focused dashboard cards and next patient context.
- “Start Case” deep link into prescription flow with `appointmentId` and `patientId`.
- Activity stream for recent appointments/bills.

### Appointments
- View own appointments by date.
- Open patient record.
- Open prescription flow for specific appointment.
- Mark diagnosis complete from appointment screen.
- If no prescription exists, explicit confirmation path allows completion without prescription.

### Queue
- View own queue with wait times and priority.
- Start consultation by moving:
- `Arrived/InQueue -> InProgress`
- Open patient details from queue.

### Prescription and Clinical Documentation
- Create prescription from:
- Queue context
- Appointment context
- Standalone mode
- Standalone mode supports selecting any patient and writing prescription.
- View patient’s previous diagnosis snapshots while prescribing.
- Add medicines manually or from local medicine search list.
- Add dosage, frequency, duration, optional instructions.
- Add advice, follow-up date, internal notes.
- Save draft (UI toast only) and final save.
- View prescription history with search/filter by appointment.
- Open detailed prescription dialog.
- Print/download prescription via generated print document.

### Reports
- Access `/reports` with live metrics and activity.
- Export summary CSV.
- Doctor has reports access, but user-admin data is permission-restricted and service counts are based on active-only service visibility.

### Patient Records
- Read-only patient directory access.
- Open detailed patient profile with history and prior encounters.

### Billing (Current Effective Behavior)
- Route access exists to `/billing`.
- Doctor has billing read permission in RBAC.
- Bill create/update endpoints require billing write permission, so write actions fail for doctor.
- Effective capability: billing visibility, not full billing control.

## Admin Perspective (A-Z Coverage of Implemented Capabilities)
### Authentication and Bootstrap
- Full authenticated admin workflow.
- Bootstrap path `/makeadmin` can create first active admin without existing login.
- After first active admin exists, admin creation endpoint requires admin permission.

### Full Operational Access
- Can access receptionist-style and doctor-style operational modules:
- patients
- add-patient
- appointments
- queue
- billing
- reports
- settings
- users
- prescriptions (direct URL access)

### User Management
- View all clinic users.
- Filter by role/status.
- Create users (doctor/receptionist) with validation and password requirements.
- Activate/deactivate users.
- Change role doctor/receptionist (with safeguards).
- Safeguards include:
- cannot deactivate own active account
- cannot change own role
- cannot mutate admin role via role switch path
- cannot change role when active doctor appointments exist
- must keep at least one active admin per clinic
- role caps enforced for active users.

### Service Catalog Management
- View active/inactive services.
- Create service with price.
- Toggle service active state.
- Services feed billing item selection and consultation defaults.

### Reports and Oversight
- View all dashboard-style operational metrics.
- View extra governance metrics in reports (active/inactive users/services).
- Export summary CSV.

## API and Backend Feature Inventory (Implemented)
### Auth
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/auth/register` (admin-only user creation)
- `POST /api/auth/makeadmin` (bootstrap logic)
- `GET /api/auth/doctors`

### Patients
- `GET /api/patients` (search/status/pagination)
- `POST /api/patients`
- `GET /api/patients/:id`
- `PATCH /api/patients/:id`

### Appointments
- `GET /api/appointments` (filters: date/status/doctor/view/page/limit)
- `POST /api/appointments`
- `PATCH /api/appointments` (status transitions with workflow checks)
- `GET /api/appointments/:id`
- `PATCH /api/appointments/:id` (status or schedule/detail update)
- `DELETE /api/appointments/:id` (cancel appointment)

### Queue Realtime
- `GET /api/realtime/appointments` (SSE stream)

### Encounters
- `GET /api/encounters`
- `POST /api/encounters`
- `GET /api/encounters/:id`
- `PATCH /api/encounters/:id`

### Prescriptions
- `GET /api/prescriptions`
- `POST /api/prescriptions`
- `GET /api/prescriptions/:id`

### Billing
- `GET /api/billing`
- `POST /api/billing`
- `GET /api/billing/:id`
- `PATCH /api/billing/:id`
- `POST /api/billing/checkout` (draft bill from appointment/encounter)

### Services
- `GET /api/services`
- `POST /api/services`
- `PATCH /api/services/:id`

### Users
- `GET /api/users`
- `PATCH /api/users/:id`

### Dashboard
- `GET /api/dashboard/stats`

## Workflow and Validation Rules (Implemented)
### Appointment Transition Rules
- Allowed statuses:
- `Scheduled`
- `Arrived`
- `InQueue`
- `InProgress`
- `Completed`
- `Cancelled`

- Core transition validation enforced.
- Role-aware transition validation enforced.
- `InProgress` lock: one active in-progress patient per doctor.
- `Completed` requires prescription unless explicit override flag.
- Completion path can auto-create encounter and draft bill if missing.

### Scheduling Rules
- Clinic hours validation (09:00-18:00).
- Time format validation.
- No past appointment creation.
- Slot conflict detection per doctor (30-minute spacing).
- Duplicate patient same-doctor same-time guard.

### Billing Rules
- Must have at least one valid bill item.
- Payment methods constrained to:
- `Cash`
- `UPI`
- `Card`
- `NetBanking`
- `Insurance`
- Tax/discount must be non-negative.
- Paid amount cannot exceed total.
- Status auto-derived (`Pending`, `PartiallyPaid`, `Paid`).

### Patient Rules
- Name min length.
- Age range validation.
- Gender enum validation.
- Phone normalization and validation.
- Duplicate phone blocked.

## Security and Platform Behavior
### Auth and Session
- JWT cookie (`session`) with 24h expiry.
- Server-side permission checks on APIs.
- Route guard in middleware + client-side guard in AuthContext.

### Middleware
- Protected route enforcement by role.
- API rate limits:
- login: 5/min
- register: 3/min
- default: 100/min
- Security headers:
- `X-Content-Type-Options`
- `X-Frame-Options`
- `X-XSS-Protection`
- `Referrer-Policy`
- `Permissions-Policy`
- CORS headers on API responses.
- Request id propagation via `x-request-id`.

### Realtime and Reliability
- Appointment updates fan out through in-memory realtime store and SSE endpoint.
- API client includes retries, timeout, and backend-status event for outage banner.

### Audit Logging
Audit logs are written for many actions:
- LOGIN/LOGOUT
- CREATE/UPDATE for Patient, User, Encounter, Prescription, Bill

## Data Model (Current)
Main collections/models:
- `User`
- `Patient`
- `Appointment`
- `Encounter`
- `Prescription`
- `PrescriptionItem`
- `Bill`
- `BillItem`
- `AuditLog`
- `Service`

Notable relations:
- Appointment links patient + doctor.
- Encounter links appointment + patient + doctor.
- Prescription links encounter + patient + doctor.
- Bill can link to encounter.
- Audit log links user and change metadata.

## Current Gaps, Constraints, and Non-Wired Features
These are present in code but constrained, partial, or not wired end-to-end:
- `components/dashboard/quick-actions.tsx` is not wired into current dashboard route.
- `components/appointments/next-appointment-widget.tsx` is present but not used in routed UI.
- Route config includes `/register`, but no public register page route exists in app router.
- Feature flags (`enableNotifications`, `enableAuditLogs`, etc.) are config-defined but not actively gating UI flows.
- Doctor can access billing route, but doctor lacks billing write permission at API layer.
- Admin can access prescriptions route by URL, but prescriptions is missing from admin sidebar menu.
- Add-patient form captures `email` and `notes`, but patient model/API does not persist these fields currently.
- Appointment cancellation API exists, but there is no visible cancellation control in current routed UI.

## Seeded Demo Baseline (Database Seed)
Seed includes:
- 1 admin, 1 doctor, 1 receptionist
- sample patients
- active services
- sample appointments (scheduled/in-queue/completed)
- sample encounter + prescription
- sample bills (paid/partially paid)
- sample audit logs

---
This report reflects the current checked-in implementation and route/API behavior at audit time.
