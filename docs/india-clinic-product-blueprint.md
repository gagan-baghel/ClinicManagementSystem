# India Clinic Product Blueprint (Admin + Receptionist + Doctor)

## 1. Product Goal
Build a role-based clinic operating system for Indian OPD workflows:
- Faster patient intake
- Controlled queue handoff from receptionist to doctor
- Structured diagnosis and prescription capture
- Clean billing and collections with India payment modes
- Auditable records for medico-legal safety

## 2. Core Roles
- `admin`: controls users, services, reports, and full operational oversight.
- `receptionist`: handles intake, appointment scheduling, queue movement, and billing desk.
- `doctor`: handles consultation, diagnosis, prescription, and case completion.

## 3. Appointment State Machine
States:
- `Scheduled`
- `Arrived`
- `InQueue`
- `InProgress`
- `Completed`
- `Cancelled`

Valid transitions:
- `Scheduled -> Arrived | InQueue | Cancelled`
- `Arrived -> InQueue | Cancelled`
- `InQueue -> InProgress | Cancelled`
- `InProgress -> Completed | Cancelled`
- `Completed` and `Cancelled` are terminal

Role transition guard:
- `receptionist`: can manage check-in and queue movement.
- `doctor`: can start consultation and complete/cancel their own appointments.
- `admin`: can perform any valid transition.

## 4. Receptionist Journey
1. Search patient by phone/name.
2. Register new patient if missing (phone normalized to avoid duplicates).
3. Create appointment for selected doctor.
4. Move appointment to `InQueue`.
5. Send patient to doctor (`InProgress`) when doctor is available.
6. After `Completed`, open billing and collect payment.
7. Schedule follow-up if required.

## 5. Doctor Journey
1. Open assigned queue.
2. Start consultation (`InProgress`) for own appointments only.
3. Record findings and create prescription.
4. Mark consultation `Completed`.
5. Review patient history and previous diagnoses.

## 6. Admin Journey
1. Manage users (activate/deactivate, role-based access).
2. Manage service catalog and pricing.
3. Monitor queue, appointments, and billing.
4. Access reports and activity trends.
5. Audit operational integrity.

## 7. India-Specific Product Rules
- Currency: INR display (`en-IN` formatting).
- Phone normalization: default canonical format `+91XXXXXXXXXX`.
- Payment methods:
  - `Cash`
  - `UPI`
  - `Card`
  - `NetBanking`
  - `Insurance`
- Billing integrity:
  - no negative totals
  - no overpayment
  - no invalid item amounts

## 8. AI Clinical Assistant (Phase 2)
Use as doctor-assist only:
- symptom summarization
- differential diagnosis suggestions
- red-flag detection
- missing-data prompts
- medication interaction checks

Safety:
- doctor remains final decision maker
- suggestion confidence visible
- every AI suggestion stored in audit logs

## 9. KPIs
- average wait time
- doctor utilization
- patient throughput per day
- billing collection efficiency
- follow-up adherence
- no-show rate

## 10. Release Readiness Checklist
- role and route access verified
- status transitions validated in API
- queue handoff tested with concurrent users
- billing calculations tested for edge cases
- duplicate patient creation blocked
- doctor-only clinical ownership enforced
