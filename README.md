# 🏥 MediFlow - Clinic Management System

![MediFlow App Screenshot](/public/appScreenshot.png)


## 🏥 Project Overview
MediFlow is a modern, comprehensive Clinic Management System designed to streamline healthcare operations. It supports role-based access for **Doctors** and **Receptionists**, facilitating efficient patient management, appointment scheduling, billing, and clinical analytics.

The application is built with **Next.js 14**, **TypeScript**, **Tailwind CSS**, and **Shadcn UI**, offering a responsive and accessible user interface.

## 🚀 Getting Started (For Beginners)

### Prerequisites
- **Node.js** version 18.17 or later ([Download here](https://nodejs.org/))
- **npm** (comes with Node.js) or **yarn**
- A **MongoDB** database (the project uses MongoDB Atlas - connection string in `.env.local`)

### Step-by-Step Setup

1. **Clone or Download the Project**
   ```bash
   git clone <repository-url>
   cd clinic-management-system
   ```

2. **Install Dependencies**
   ```bash
   npm install
   ```
   This will download all required packages. It may take a few minutes.

3. **Set Up the Database**
   ```bash
   npx prisma db push
   ```
   This creates the database schema in MongoDB.

4. **Seed the Database with Test Data**
   ```bash
   npx prisma db seed
   ```
   This creates:
   - 2 test users (1 doctor, 1 receptionist)
   - 3 sample patients
   - Sample appointments, prescriptions, and bills

5. **Start the Development Server**
   ```bash
   npm run dev
   ```

6. **Open the Application**
   - Open your browser and go to: [http://localhost:3000](http://localhost:3000)
  - You'll see the login page with quick login buttons

### 🔑 Test Credentials

Use these credentials to log in and test the application:

**Doctor Account:**
- Email: `doctor@mediflow.com`
- Password: `Doctor@123`
- Access: Full system access (all features)

**Receptionist Account:**
- Email: `reception@mediflow.com`
- Password: `Reception@123`
- Access: Front desk operations only

> 💡 **Tip**: Use the "Quick Demo Login" buttons on the login page for instant access!

## 👥 User Roles & Access

The system implements a strict role-based access control (RBAC) system.

### 1. Doctor (Highest Privilege)
*   **Role Key**: `doctor`
*   **Default Login**: Dr. Smith
*   **Capabilities**:
    *   **Full System Access**: Can access all modules including Administrative Settings and Financial Reports.
    *   **Clinical Management**: View patient queues, create prescriptions, view medical history.
    *   **Analytics**: View revenue, patient trends, and diagnosis reports.
    *   **Settings**: Manage clinic profile, services, and other doctors.
*   **Dashboard**: Shows appointments, queue status, revenue metrics, and pending bills.

### 2. Receptionist
*   **Role Key**: `receptionist`
*   **Default Login**: Sarah Johnson
*   **Capabilities**:
    *   **Front Desk Operations**: Register patients, schedule appointments, check-in patients.
    *   **Billing**: Generate invoices and process payments.
    *   **Restricted Access**: Cannot access clinical prescriptions, detailed medical reports, or system settings.
*   **Dashboard**: Shows appointment schedule, check-in status, and waiting queue.

## 🧭 Navigation Structure

The application features a responsive sidebar navigation that adapts based on the logged-in user's role.

### Doctor Navigation
*   **Dashboard** (`/dashboard`): Overview of daily metrics and quick actions.
*   **Patient Queue** (`/queue`): Live queue management for consultations.
*   **Appointments** (`/appointments`): Calendar and list view of all bookings.
*   **Patient Records** (`/patients`): Directory of all patients with medical history.
*   **Prescriptions** (`/prescriptions`): Create and view patient prescriptions.
*   **Billing** (`/billing`): Manage invoices and track revenue.
*   **Reports** (`/reports`): Financial and operational analytics.
*   **Settings** (`/settings`): System configuration, doctor management, service rates.

### Receptionist Navigation
*   **Dashboard** (`/dashboard`): Front desk overview.
*   **Patients** (`/patients`): Patient registration and directory.
*   **Add Patient** (`/add-patient`): Quick access shortcut for registration.
*   **Appointments** (`/appointments`): Scheduling and check-in management.
*   **Billing** (`/billing`): Invoice generation and payment recording.

## 👥 User Management (Doctor Only)

### Creating New Users

Only doctors can create and manage system users (other doctors and receptionists).

**Steps to Create a New User:**

1. **Login as Doctor** using the credentials above
2. **Navigate to Users** from the sidebar menu
3. **Click "Create New User"** button
4. **Fill in the form:**
   - Full Name (e.g., "Dr. Jane Doe")
   - Email (must be unique)
   - Role (Doctor or Receptionist)
   - Password (or click "Generate" for a strong password)
5. **Click "Create User"**

**Password Requirements:**
- Minimum 8 characters
- At least one uppercase letter
- At least one lowercase letter
- At least one number

**User Management Features:**
- View all users in a table
- Filter by role (Doctors, Receptionists)
- Filter by status (Active, Inactive)
- Activate/Deactivate users
- See last login time for each user
- Statistics dashboard showing user counts

## 📂 Project Structure

```
clinic-management-system/
├── app/                        # Next.js App Router
│   ├── (dashboard)/            # Protected routes layout group
│   │   ├── appointments/       # Appointment management page
│   │   ├── add-patient/        # Patient registration form
│   │   ├── billing/            # Billing & Invoicing page
│   │   ├── dashboard/          # Main dashboard overview
│   │   ├── patients/           # Patient list & details
│   │   ├── prescriptions/      # Prescription management
│   │   ├── queue/              # Doctor's patient queue
│   │   ├── reports/            # Analytics & Reports
│   │   └── settings/           # System configuration
│   ├── layout.tsx              # Root layout
│   └── page.tsx                # Login page (Root)
├── components/                 # React Components
│   ├── appointments/           # Appointment specific components
│   ├── auth/                   # Login forms
│   ├── billing/                # Billing tables and forms
│   ├── dashboard/              # Dashboard widgets
│   ├── doctor/                 # Queue and Prescription components
│   ├── patients/               # Patient forms and lists
│   ├── reports/                # Charts and report views
│   ├── settings/               # Settings forms
│   └── ui/                     # Shadcn UI reusable components
├── config/
│   ├── roles.ts                # Role definitions and route permissions
│   └── site.ts                 # Site-wide configuration
├── contexts/
│   └── AuthContext.tsx         # Authentication state management
├── lib/                        # Utility functions
├── services/                   # Mock data services
└── types/                      # TypeScript definitions
    └── index.ts                # Core type interfaces
```

## 🛠 Features & Workflows

### 1. Patient Registration (`/add-patient`)
*   **Form**: Captures Name, Age, Gender, Contact, Blood Group, Address.
*   **Medical Info**: Allows adding Allergies and Pre-existing conditions via tag input.
*   **Validation**: Checks for duplicates based on Name and Contact number.
*   **Flow**: On success, offers to immediately schedule an appointment.

### 2. Appointment Scheduling (`/appointments`)
*   **Views**: List view with status badges (Scheduled, In Queue, Completed).
*   **Actions**:
    *   **New**: Open dialog to select Patient, Doctor, Date, Time, and Reason.
    *   **Check-in**: Receptionist marks patient as "In Queue".
    *   **Status Updates**: Doctor marks as "In Progress" or "Completed".

### 3. Queue Management (`/queue`) - *Doctor Only*
*   **Display**: Sorted by Priority (Urgent > Normal) and Time.
*   **Patient Card**: Shows name, wait time, and reason.
*   **Actions**:
    *   **View Details**: Opens modal with full medical history (Tabs: Info, History, Prescriptions).
    *   **Create Prescription**: Links directly to the prescription form for that patient.

### 4. Prescription System (`/prescriptions`)
*   **Creation**:
    *   Auto-fills patient data if coming from Queue.
    *   **Medicines**: Dynamic table to add multiple drugs with Dosage, Frequency, and Duration.
    *   **Diagnosis**: Input field for medical findings.
    *   **Advice**: Text area for general instructions.
*   **Output**: Generates a printable/downloadable format (Dialog view).

### 5. Billing & Invoicing (`/billing`)
*   **Creation**: Select Patient, add Service items (Consultation, Labs, Radiology).
*   **Calculations**: Auto-calculates Subtotal, GST (configurable), and Discount.
*   **Payment**: Supports Cash, UPI, Card.
*   **History**: Searchable table of all past invoices.

### 6. Reports & Analytics (`/reports`) - *Doctor Only*
*   **Charts**:
    *   **Revenue Trend**: Line chart comparing Revenue vs Patient Volume.
    *   **Diagnoses**: Pie chart of common conditions.
*   **Daily Report**: Table showing daily appointments, revenue, and efficiency.
*   **Exports**: Capability to download CSV reports for Daily Collections and Patient Lists.

### 7. Settings (`/settings`) - *Doctor Only*
*   **Clinic Profile**: Update Name, Address, Phone, Working Hours.
*   **Doctor Management**: Add/Edit/Deactivate doctors and set consultation fees.
*   **Services**: Manage rate card for different services (Consultation, Lab, etc.).
*   **Billing Config**: Set GST number and tax rates.

## 🔐 Authentication & Security
*   **Mechanism**: Uses `AuthContext` with `localStorage` persistence for session management.
*   **Protection**:
    *   Public routes: Login (`/`).
    *   Protected routes: All dashboard pages.
    *   **Route Guards**: `AuthContext` middleware checks `ROLE_ROUTES` config to block unauthorized access (e.g., Receptionists cannot access `/reports`).

## 💻 Technical Details
*   **State Management**: React Context (`AuthContext`) + Local Component State.
*   **Data Source**: Currently uses `services/mock-data.ts`. Ready for API integration by replacing service methods.
*   **UI Framework**: Tailwind CSS with Shadcn UI (Radix Primitives).
*   **Charts**: Recharts library for analytics visualization.
*   **Icons**: Lucide React.

---
*Documentation generated for MediFlow v1.0.0*

Backend Migration Verification Walkthrough
The MediFlow backend has been successfully migrated to SQL Server with Next.js API Routes.

1. Prerequisites
Ensure your local environment is running:

Database: Docker container mediflow-sql (SQL Server) is up.
App: npm run dev
2. Verification Steps
A. Authentication & Session Persistence
Login: Go to http://localhost:3000. Login as Doctor (auto-login button).
Verify: You should be redirected to /dashboard.
Persistence: Refresh the page. You should remain logged in.
Logout: Click Logout. You should return to the login screen.
B. Patient Management
List: Navigate to Patients. You should see the seeded data (John Doe, Jane Smith).
Create: Click "Add Patient". Fill in details.
Verify: The new patient should appear in the list immediately.
Advanced: Check DB: docker exec -it mediflow-sql /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P "StrongPass@123" -C -Q "SELECT TOP 1 * FROM mediflow.dbo.Patient ORDER BY createdAt DESC"
C. Appointments & Queue (Doctor View)
Schedule: Go to Appointments. Create a new appointment for a patient.
Status: Check the Queue page. The appointment should appear if status is "Scheduled" or "InQueue".
Update: In the appointments list, change status. It should persist.
D. Prescriptions (Transactional Write)
Queue: Go to Queue. Select a patient.
Prescribe: Click "Create Prescription". Add medicines.
Submit: Click "Save".
Verify:
The prescription is saved (viewable in Patient Details).
The appointment status might automatically update to "Completed" (business logic).
E. Billing & Analytics
Dashboard: Check the "Total Revenues" and "Total Patients" cards. These are now live aggregates from the DB.
Billing: Create a new Bill. Verify it adds to the Revenue stats on the dashboard.
3. Technical Verification
Prisma Studio: Run npx prisma studio to inspect the database content via UI.
Logs: Check terminal for API request logs (GET /api/patients 200).
