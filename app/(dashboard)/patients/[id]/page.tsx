import { PatientDetailsView } from "@/components/patients/patient-details-view"

export default async function PatientDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <PatientDetailsView patientId={id} />
}
