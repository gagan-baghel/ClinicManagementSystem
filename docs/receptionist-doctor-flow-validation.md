# Receptionist to Doctor Flow Validation Matrix

## Real-World Scenario

- Doctors:
1. Dr. Spine Specialist
2. Dr. ENT Specialist
- Front desk: 1 receptionist
- Goal: each patient appears only in the selected doctor's queue and dashboard flow.

## Flow Table

| Step | Actor | Action | System Update | Expected Effect |
|---|---|---|---|---|
| 1 | Receptionist | Create user as `doctor` or `receptionist` | `/api/auth/register` writes role exactly as selected | Correct dashboard and permissions by role |
| 2 | Receptionist/Admin | Fetch doctor list | `/api/auth/doctors` returns active doctors in same clinic only | Only valid doctors shown for assignment |
| 3 | Receptionist | Register patient + assign doctor + schedule | `/api/appointments` validates doctor is active + role=doctor + same clinic | Appointment safely bound to selected doctor |
| 4 | Receptionist | Move patient to queue | `/api/appointments` status `Scheduled/Arrived -> InQueue` | Patient visible in queue for assigned doctor |
| 5 | Doctor/Admin | Start consultation | status `Arrived/InQueue/OnHold -> InProgress` | Front desk cannot start consult; only doctor/admin can |
| 6 | Doctor | Start/continue consultation | encounter ensured in `InProgress` | Consultation lifecycle tied to encounter |
| 7 | Doctor | Save prescription + complete | `InProgress -> Completed` with prescription guard | Front desk can proceed with billing handoff |
| 8 | Receptionist | Open billing from completed appointment | `/api/billing/checkout` creates/fetches bill | Correct bill appears for that patient |

## Guardrails Implemented

| Area | Guard |
|---|---|
| User role integrity | Role normalized + persisted server-side; role change available with admin safety checks |
| Clinic isolation | User lists and doctor lists scoped by clinic |
| Doctor assignment safety | Appointment creation rejects inactive/non-doctor/wrong-clinic assignees |
| Doctor ownership | Doctor can update only appointments assigned to their own user id |
| Status transition safety | Role-based state machine enforcement on appointment status updates |
| Transition audit | Each status move stored in `appointment_status_transitions` with actor + reason |
| Queue realism | Supports `OnHold` and `NoShow` with milestone timestamps |
| Billing integrity | Bill lifecycle `DRAFT -> FINAL -> VOID` and payment status tracking |
| Admin safety | No self-deactivation, no self-role-change, cannot remove last active admin |
| Role-change safety | Cannot change doctor/receptionist role if active appointments are still assigned |

## Suggested Manual QA Script (5 Minutes)

1. Create two doctors (`Dr Spine`, `Dr ENT`) and one receptionist.
2. Login as receptionist and create two patients.
3. Assign patient A to `Dr Spine`, patient B to `Dr ENT`, click `Save & Send to Queue`.
4. Open queue as receptionist and confirm each patient shows under selected doctor card.
5. Login as `Dr Spine`: confirm only patient A appears.
6. Login as `Dr ENT`: confirm only patient B appears.
7. Complete one consultation and verify billing button/path is enabled for that appointment.
