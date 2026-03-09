"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Plus, Search, Receipt, Loader2, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { useToast } from "@/hooks/use-toast"
import { api } from "@/lib/api-client"
import { formatCurrency, formatDateForDisplay, formatStatusLabel } from "@/lib/utils"
import { useAuth } from "@/contexts/AuthContext"

interface BillItemInput {
  description: string
  amount: number
}

interface BillRow {
  id: string
  patientName: string
  date: string
  subtotal: number
  tax: number
  discount: number
  totalAmount: number
  paidAmount: number
  balanceAmount: number
  status: string
  billStatus: string
  paymentStatus: string
  paymentMethod: string
}

interface PatientOption {
  id: string
  name: string
  insuranceInfo?: {
    provider?: string
    policyNumber?: string
    validUntil?: string
  }
}

interface ServiceOption {
  id: string
  name: string
  price: number
}

const COMMON_EXTRA_CHARGES: BillItemInput[] = [
  { description: "Registration", amount: 100 },
  { description: "Injection", amount: 250 },
  { description: "Dressing", amount: 300 },
  { description: "Nebulization", amount: 350 },
  { description: "Lab Sample Collection", amount: 200 },
]

type BillingTab = "active" | "history"

function isBillSettled(bill: BillRow) {
  if (bill.billStatus === "VOID") return true
  if (bill.paymentStatus === "PAID" || bill.paymentStatus === "REFUNDED") return true
  return bill.balanceAmount <= 0.01
}

export function BillingManagement() {
  const { toast } = useToast()
  const { user } = useAuth()
  const isReadOnly = user?.role === "doctor"
  const canCreateFromBilling = false
  const [searchTerm, setSearchTerm] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [bills, setBills] = useState<BillRow[]>([])
  const [patients, setPatients] = useState<PatientOption[]>([])
  const [services, setServices] = useState<ServiceOption[]>([])
  const [items, setItems] = useState<BillItemInput[]>([])
  const [selectedPatientId, setSelectedPatientId] = useState("")
  const [selectedServiceId, setSelectedServiceId] = useState("")
  const [tax, setTax] = useState("0")
  const [discount, setDiscount] = useState("0")
  const [billingTab, setBillingTab] = useState<BillingTab>("active")
  const [paymentMethod, setPaymentMethod] = useState("Cash")
  const [paidAmount, setPaidAmount] = useState("0")
  const [editingBill, setEditingBill] = useState<BillRow | null>(null)
  const [editPaymentMethod, setEditPaymentMethod] = useState("Cash")
  const [editCollectAmount, setEditCollectAmount] = useState("0")
  const [editTax, setEditTax] = useState("0")
  const [editDiscount, setEditDiscount] = useState("0")
  const [editCommonCharge, setEditCommonCharge] = useState("")
  const [editCustomLabel, setEditCustomLabel] = useState("")
  const [editCustomAmount, setEditCustomAmount] = useState("")
  const [extraItems, setExtraItems] = useState<BillItemInput[]>([])

  const fetchBills = useCallback(async () => {
    setLoading(true)
    const response = await api.billing.getAll({ limit: 200 })
    if (response.error || !response.data) {
      toast({
        title: "Failed to load bills",
        description: response.error || "Please try again.",
        variant: "destructive",
      })
      setBills([])
      setLoading(false)
      return
    }
    const list = Array.isArray(response.data) ? response.data : []
    setBills(
      list.map((b: any) => ({
        id: b.id,
        patientName: b.patient?.name || "Unknown",
        date: b.date,
        subtotal: b.subtotal,
        tax: b.tax,
        discount: b.discount,
        totalAmount: b.totalAmount,
        paidAmount: b.paidAmount,
        balanceAmount: b.balanceAmount,
        status: b.status,
        billStatus: b.billStatus || "DRAFT",
        paymentStatus: b.paymentStatus || "UNPAID",
        paymentMethod: b.paymentMethod,
      })),
    )
    setLoading(false)
  }, [toast])

  const fetchDependencies = useCallback(async () => {
    const [patientsRes, servicesRes] = await Promise.all([
      api.patients.getAll({ limit: 300 }),
      api.services.getAll(),
    ])
    const patientList = Array.isArray(patientsRes.data) ? patientsRes.data : []
    setPatients(
      patientList.map((p: any) => ({
        id: p.id,
        name: p.name,
        insuranceInfo: p.insuranceInfo || undefined,
      })),
    )
    const serviceList = Array.isArray(servicesRes.data) ? servicesRes.data : []
    setServices(serviceList.map((s: any) => ({ id: s.id, name: s.name, price: s.price })))
  }, [])

  useEffect(() => {
    fetchBills()
    fetchDependencies()
  }, [fetchBills, fetchDependencies])

  const searchedBills = useMemo(
    () =>
      bills.filter(
        (bill) =>
          bill.patientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          bill.status.toLowerCase().includes(searchTerm.toLowerCase()) ||
          bill.paymentStatus.toLowerCase().includes(searchTerm.toLowerCase()),
      ),
    [bills, searchTerm],
  )
  const activeBills = useMemo(() => searchedBills.filter((bill) => !isBillSettled(bill)), [searchedBills])
  const historyBills = useMemo(() => searchedBills.filter((bill) => isBillSettled(bill)), [searchedBills])
  const visibleBills = billingTab === "active" ? activeBills : historyBills
  const extraItemsTotal = useMemo(() => extraItems.reduce((sum, item) => sum + item.amount, 0), [extraItems])
  const projectedTotal = useMemo(() => {
    if (!editingBill) return 0
    return editingBill.subtotal + extraItemsTotal + Number(editTax || 0) - Number(editDiscount || 0)
  }, [editingBill, extraItemsTotal, editTax, editDiscount])
  const currentPaidAmount = editingBill?.paidAmount || 0
  const collectNowAmount = Number(editCollectAmount || 0)
  const nextPaidTotal = Math.max(0, currentPaidAmount + (Number.isFinite(collectNowAmount) ? collectNowAmount : 0))
  const projectedBalanceAfterCollection = Math.max(0, projectedTotal - nextPaidTotal)

  const addServiceItem = () => {
    const service = services.find((s) => s.id === selectedServiceId)
    if (!service) return
    setItems((prev) => [...prev, { description: service.name, amount: service.price }])
    setSelectedServiceId("")
  }

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.amount, 0), [items])
  const total = subtotal + Number(tax || 0) - Number(discount || 0)
  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId),
    [patients, selectedPatientId],
  )

  const resetForm = () => {
    setItems([])
    setSelectedPatientId("")
    setSelectedServiceId("")
    setTax("0")
    setDiscount("0")
    setPaymentMethod("Cash")
    setPaidAmount("0")
  }

  const createBill = async () => {
    if (!selectedPatientId || items.length === 0) {
      toast({
        title: "Missing information",
        description: "Select patient and add at least one service.",
        variant: "destructive",
      })
      return
    }

    setSaving(true)
    const response = await api.billing.create({
      patientId: selectedPatientId,
      items,
      tax: Number(tax || 0),
      discount: Number(discount || 0),
      paymentMethod,
      paidAmount: Number(paidAmount || 0),
    })
    setSaving(false)

    if (response.error) {
      toast({
        title: "Failed to create bill",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Bill created",
      description: "Invoice saved successfully.",
    })
    setOpen(false)
    resetForm()
    fetchBills()
  }

  const openPaymentDialog = (bill: BillRow) => {
    setEditingBill(bill)
    setEditPaymentMethod(bill.paymentMethod || "Cash")
    setEditCollectAmount(String(Math.max(0, bill.balanceAmount || 0)))
    setEditTax(String(bill.tax || 0))
    setEditDiscount(String(bill.discount || 0))
    setEditCommonCharge("")
    setEditCustomLabel("")
    setEditCustomAmount("")
    setExtraItems([])
    setEditOpen(true)
  }

  const updateBillPayment = async () => {
    if (!editingBill) return
    const structuralChanges =
      extraItems.length > 0 ||
      Number(editTax || 0) !== Number(editingBill.tax || 0) ||
      Number(editDiscount || 0) !== Number(editingBill.discount || 0)
    const normalizedCollectAmount = Number(editCollectAmount || 0)

    if (!Number.isFinite(normalizedCollectAmount) || normalizedCollectAmount < 0) {
      toast({
        title: "Invalid collection amount",
        description: "Enter a valid amount collected in this payment.",
        variant: "destructive",
      })
      return
    }

    if (normalizedCollectAmount === 0 && !structuralChanges) {
      toast({
        title: "Nothing to save",
        description: "Enter the amount collected now or update the bill details.",
        variant: "destructive",
      })
      return
    }

    if (nextPaidTotal - projectedTotal > 0.01) {
      toast({
        title: "Collection exceeds balance",
        description: "Amount collected now cannot exceed the remaining bill balance.",
        variant: "destructive",
      })
      return
    }

    setSaving(true)
    const response = await api.billing.update(editingBill.id, {
      paymentMethod: editPaymentMethod,
      paidAmount: nextPaidTotal,
      tax: Number(editTax || 0),
      discount: Number(editDiscount || 0),
      addItems: extraItems,
    })
    setSaving(false)

    if (response.error) {
      toast({
        title: "Failed to update bill",
        description: response.error,
        variant: "destructive",
      })
      return
    }

    toast({
      title: normalizedCollectAmount > 0 ? "Payment collected" : "Bill updated",
      description:
        normalizedCollectAmount > 0
          ? `Collected ${formatCurrency(normalizedCollectAmount)}. Remaining balance: ${formatCurrency(Math.max(0, projectedTotal - nextPaidTotal))}.`
          : "Bill details saved successfully.",
    })
    setEditOpen(false)
    setEditingBill(null)
    setExtraItems([])
    fetchBills()
  }

  const addCommonExtra = () => {
    const option = COMMON_EXTRA_CHARGES.find((item) => item.description === editCommonCharge)
    if (!option) return
    setExtraItems((prev) => [...prev, option])
    setEditCommonCharge("")
  }

  const addCustomExtra = () => {
    const label = editCustomLabel.trim()
    const amount = Number(editCustomAmount)
    if (!label || !Number.isFinite(amount) || amount <= 0) {
      toast({
        title: "Invalid extra item",
        description: "Enter description and valid amount.",
        variant: "destructive",
      })
      return
    }
    setExtraItems((prev) => [...prev, { description: label, amount }])
    setEditCustomLabel("")
    setEditCustomAmount("")
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Billing</h2>
          <p className="text-muted-foreground">Real-time invoices and payment tracking</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button disabled={!canCreateFromBilling || isReadOnly}>
              <Plus className="h-4 w-4 mr-2" />
              New Bill
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Create Bill</DialogTitle>
              <DialogDescription>Generate invoice for a patient</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1">
                <Label>Patient</Label>
                <Select value={selectedPatientId} onValueChange={setSelectedPatientId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select patient" />
                  </SelectTrigger>
                  <SelectContent>
                    {patients.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedPatient?.insuranceInfo?.provider && (
                  <div className="rounded border p-2 text-xs text-muted-foreground">
                    <div><span className="font-medium">Insurance:</span> {selectedPatient.insuranceInfo.provider}</div>
                    <div><span className="font-medium">Policy:</span> {selectedPatient.insuranceInfo.policyNumber || "-"}</div>
                    <div><span className="font-medium">Valid Until:</span> {selectedPatient.insuranceInfo.validUntil ? formatDateForDisplay(selectedPatient.insuranceInfo.validUntil) : "-"}</div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-[1fr_auto] gap-2">
                <Select value={selectedServiceId} onValueChange={setSelectedServiceId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select service" />
                  </SelectTrigger>
                  <SelectContent>
                      {services.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} - {formatCurrency(s.price)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button variant="outline" onClick={addServiceItem} disabled={!selectedServiceId}>
                  Add
                </Button>
              </div>

              <div className="space-y-2">
                {items.map((item, index) => (
                  <div key={`${item.description}-${index}`} className="flex items-center justify-between rounded border p-2">
                    <div>{item.description}</div>
                    <div className="flex items-center gap-3">
                      <span>{formatCurrency(item.amount)}</span>
                      <Button variant="ghost" size="sm" onClick={() => removeItem(index)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
                {items.length === 0 && <div className="text-sm text-muted-foreground">No items added yet.</div>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Tax</Label>
                  <Input type="number" value={tax} onChange={(e) => setTax(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Discount</Label>
                  <Input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Payment Method</Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Cash">Cash</SelectItem>
                      <SelectItem value="UPI">UPI</SelectItem>
                      <SelectItem value="Card">Card</SelectItem>
                      <SelectItem value="NetBanking">Net Banking</SelectItem>
                      <SelectItem value="Insurance">Insurance</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Paid Amount</Label>
                  <Input type="number" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
                </div>
              </div>

              <div className="rounded border p-3 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
                <div className="flex justify-between"><span>Total</span><span className="font-semibold">{formatCurrency(total)}</span></div>
              </div>

              <Button onClick={createBill} disabled={saving || isReadOnly} className="w-full">
                {saving ? "Saving..." : "Create Bill"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {isReadOnly && (
        <Card className="border-amber-500/40 bg-amber-500/10">
          <CardContent className="pt-6 text-sm">
            Read-only billing access for doctors. Front desk or admin should handle billing changes.
          </CardContent>
        </Card>
      )}

      {!canCreateFromBilling && (
        <Card className="border-primary/25">
          <CardContent className="pt-6 text-sm text-muted-foreground">
            Bill drafts are created automatically once consultation is completed. Use this screen to collect and settle payments.
          </CardContent>
        </Card>
      )}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[88vh] max-w-5xl overflow-hidden p-0">
          <DialogHeader>
            <div className="border-b border-border/70 px-6 py-5">
              <DialogTitle>Update Bill Payment</DialogTitle>
              <DialogDescription>
                {editingBill ? `${editingBill.patientName} • Bill ${editingBill.id.slice(-6)}` : "Update payment details"}
              </DialogDescription>
            </div>
          </DialogHeader>
          {editingBill && (
            <div className="grid max-h-[calc(88vh-88px)] gap-0 lg:grid-cols-[1.2fr_0.8fr]">
              <div className="overflow-y-auto px-6 py-5">
                <div className="space-y-5">
                  <div className="space-y-1">
                    <Label>Payment Method</Label>
                    <Select
                      value={editPaymentMethod}
                      onValueChange={(value) => {
                        setEditPaymentMethod(value)
                      }}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Cash">Cash</SelectItem>
                        <SelectItem value="UPI">UPI</SelectItem>
                        <SelectItem value="Card">Card</SelectItem>
                        <SelectItem value="NetBanking">Net Banking</SelectItem>
                        <SelectItem value="Insurance">Insurance</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label>Collect now</Label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setEditCollectAmount(String(Math.max(0, projectedTotal - currentPaidAmount)))}
                      >
                        Collect full balance
                      </Button>
                    </div>
                    <Input
                      type="number"
                      min={0}
                      max={Math.max(0, projectedTotal - currentPaidAmount)}
                      value={editCollectAmount}
                      onChange={(e) => setEditCollectAmount(e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Enter only the amount being collected in this transaction, not the lifetime total already paid.
                    </p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1">
                      <Label>Tax</Label>
                      <Input type="number" value={editTax} onChange={(e) => setEditTax(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label>Discount</Label>
                      <Input type="number" value={editDiscount} onChange={(e) => setEditDiscount(e.target.value)} />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Add Common Charges</Label>
                    <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                      <Select value={editCommonCharge} onValueChange={setEditCommonCharge}>
                        <SelectTrigger><SelectValue placeholder="Select common charge" /></SelectTrigger>
                        <SelectContent>
                          {COMMON_EXTRA_CHARGES.map((item) => (
                            <SelectItem key={item.description} value={item.description}>
                              {item.description} - {formatCurrency(item.amount)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button variant="outline" onClick={addCommonExtra} disabled={!editCommonCharge}>Add</Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Add Custom Charge</Label>
                    <div className="grid gap-2 md:grid-cols-[1fr_140px_auto]">
                      <Input
                        placeholder="Description"
                        value={editCustomLabel}
                        onChange={(e) => setEditCustomLabel(e.target.value)}
                      />
                      <Input
                        type="number"
                        placeholder="Amount"
                        value={editCustomAmount}
                        onChange={(e) => setEditCustomAmount(e.target.value)}
                      />
                      <Button variant="outline" onClick={addCustomExtra}>Add</Button>
                    </div>
                  </div>

                  {extraItems.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-border/70 bg-muted/20 p-4">
                      <div className="text-sm font-medium">Extra items to add</div>
                      {extraItems.map((item, idx) => (
                        <div key={`${item.description}-${idx}`} className="flex items-center justify-between gap-3 text-sm">
                          <span className="min-w-0">{item.description}</span>
                          <div className="flex items-center gap-2">
                            <span>{formatCurrency(item.amount)}</span>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setExtraItems((prev) => prev.filter((_, i) => i !== idx))}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <Button onClick={updateBillPayment} disabled={saving || isReadOnly} className="w-full">
                    {saving ? "Saving..." : "Collect Payment"}
                  </Button>
                </div>
              </div>

              <aside className="border-t border-border/70 bg-muted/20 px-6 py-5 lg:border-l lg:border-t-0">
                <div className="space-y-4 lg:sticky lg:top-0">
                  <div className="rounded-xl border border-border/70 bg-background/90 p-4 text-sm space-y-2">
                    <div className="flex justify-between"><span>Total</span><span>{formatCurrency(editingBill.totalAmount)}</span></div>
                    <div className="flex justify-between"><span>Already Paid</span><span>{formatCurrency(editingBill.paidAmount)}</span></div>
                    <div className="flex justify-between font-medium"><span>Current Balance</span><span>{formatCurrency(editingBill.balanceAmount)}</span></div>
                  </div>

                  <div className="rounded-xl border border-border/70 bg-background/90 p-4 text-sm space-y-2">
                    <div className="text-sm font-medium text-foreground">Payment preview</div>
                    <div className="flex justify-between"><span>Base Subtotal</span><span>{formatCurrency(editingBill.subtotal)}</span></div>
                    <div className="flex justify-between"><span>Extra Charges</span><span>{formatCurrency(extraItemsTotal)}</span></div>
                    <div className="flex justify-between font-medium"><span>Projected Total</span><span>{formatCurrency(projectedTotal)}</span></div>
                    <div className="flex justify-between"><span>Collecting Now</span><span>{formatCurrency(Math.max(0, collectNowAmount || 0))}</span></div>
                    <div className="flex justify-between"><span>Paid After Save</span><span>{formatCurrency(nextPaidTotal)}</span></div>
                    <div className="flex justify-between font-medium"><span>Balance After Save</span><span>{formatCurrency(projectedBalanceAfterCollection)}</span></div>
                  </div>

                  <div className="rounded-xl border border-border/70 bg-background/90 p-4 text-sm text-muted-foreground">
                    Review the numbers on the right while entering values on the left. This keeps collection simple and prevents overcharging.
                  </div>
                </div>
              </aside>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5" />
              Billing
            </CardTitle>
            <Tabs value={billingTab} onValueChange={(value) => setBillingTab(value as BillingTab)}>
              <TabsList>
                <TabsTrigger value="active">Active ({activeBills.length})</TabsTrigger>
                <TabsTrigger value="history">History ({historyBills.length})</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <CardDescription>Live records from billing API</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="relative mb-4">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by patient or status..."
              className="pl-8"
            />
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading bills...
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Patient</TableHead>
                    <TableHead>Subtotal</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Paid</TableHead>
                    <TableHead>Balance</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleBills.map((bill) => (
                    <TableRow key={bill.id}>
                      <TableCell>{formatDateForDisplay(bill.date)}</TableCell>
                      <TableCell className="font-medium">{bill.patientName}</TableCell>
                      <TableCell>{formatCurrency(bill.subtotal)}</TableCell>
                      <TableCell>{formatCurrency(bill.totalAmount)}</TableCell>
                      <TableCell>{formatCurrency(bill.paidAmount)}</TableCell>
                      <TableCell>{formatCurrency(bill.balanceAmount)}</TableCell>
                      <TableCell>
                        <Badge variant={bill.status === "Paid" ? "default" : "secondary"}>{formatStatusLabel(bill.status)}</Badge>
                      </TableCell>
                      <TableCell>{bill.paymentMethod}</TableCell>
                      <TableCell>
                        {isBillSettled(bill) ? (
                          <Button size="sm" variant="outline" disabled>
                            View Receipt
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isReadOnly}
                            onClick={() => openPaymentDialog(bill)}
                          >
                            Collect Payment
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {visibleBills.length === 0 && (
                <div className="text-center py-8 text-muted-foreground">
                  {billingTab === "active" ? "No active bills pending settlement." : "No completed bills in history."}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
