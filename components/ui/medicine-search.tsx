"use client"

import { useState, useRef, useEffect } from "react"
import { Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

interface Medicine {
  id: string
  name: string
  genericName?: string
  strength: string
  form: string
  manufacturer?: string
}

interface MedicineSearchProps {
  onSelect: (medicine: Medicine) => void
  placeholder?: string
  className?: string
}

// Mock medicine database
const medicineDatabase: Medicine[] = [
  {
    id: "1",
    name: "Paracetamol",
    genericName: "Acetaminophen",
    strength: "500mg",
    form: "Tablet",
    manufacturer: "Generic",
  },
  { id: "2", name: "Ibuprofen", genericName: "Ibuprofen", strength: "400mg", form: "Tablet", manufacturer: "Generic" },
  {
    id: "3",
    name: "Amoxicillin",
    genericName: "Amoxicillin",
    strength: "250mg",
    form: "Capsule",
    manufacturer: "Generic",
  },
  {
    id: "4",
    name: "Omeprazole",
    genericName: "Omeprazole",
    strength: "20mg",
    form: "Capsule",
    manufacturer: "Generic",
  },
  { id: "5", name: "Cetirizine", genericName: "Cetirizine", strength: "10mg", form: "Tablet", manufacturer: "Generic" },
  { id: "6", name: "Metformin", genericName: "Metformin", strength: "500mg", form: "Tablet", manufacturer: "Generic" },
  { id: "7", name: "Amlodipine", genericName: "Amlodipine", strength: "5mg", form: "Tablet", manufacturer: "Generic" },
  {
    id: "8",
    name: "Atorvastatin",
    genericName: "Atorvastatin",
    strength: "20mg",
    form: "Tablet",
    manufacturer: "Generic",
  },
  { id: "9", name: "Losartan", genericName: "Losartan", strength: "50mg", form: "Tablet", manufacturer: "Generic" },
  {
    id: "10",
    name: "Aspirin",
    genericName: "Acetylsalicylic acid",
    strength: "75mg",
    form: "Tablet",
    manufacturer: "Generic",
  },
]

export function MedicineSearch({ onSelect, placeholder = "Search medicines...", className }: MedicineSearchProps) {
  const [searchTerm, setSearchTerm] = useState("")
  const [isOpen, setIsOpen] = useState(false)
  const [filteredMedicines, setFilteredMedicines] = useState<Medicine[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (searchTerm.length > 0) {
      const filtered = medicineDatabase.filter(
        (medicine) =>
          medicine.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          medicine.genericName?.toLowerCase().includes(searchTerm.toLowerCase()),
      )
      setFilteredMedicines(filtered)
      setIsOpen(true)
    } else {
      setFilteredMedicines([])
      setIsOpen(false)
    }
  }, [searchTerm])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        inputRef.current &&
        !inputRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false)
      }
    }

    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  const handleSelect = (medicine: Medicine) => {
    onSelect(medicine)
    setSearchTerm("")
    setIsOpen(false)
  }

  return (
    <div className={`relative ${className}`}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          type="text"
          placeholder={placeholder}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          onFocus={() => searchTerm.length > 0 && setIsOpen(true)}
          className="pl-10"
        />
      </div>

      {isOpen && filteredMedicines.length > 0 && (
        <div
          ref={dropdownRef}
          className="absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {filteredMedicines.map((medicine) => (
            <div
              key={medicine.id}
              className="relative flex cursor-pointer select-none items-center rounded-sm px-2 py-2 text-sm outline-none hover:bg-accent hover:text-accent-foreground"
              onClick={() => handleSelect(medicine)}
            >
              <div className="flex-1">
                <div className="font-medium">{medicine.name}</div>
                <div className="text-xs text-muted-foreground">
                  {medicine.genericName && `${medicine.genericName} • `}
                  {medicine.strength} • {medicine.form}
                </div>
              </div>
              <Badge variant="outline" className="ml-2 text-xs">
                {medicine.strength}
              </Badge>
            </div>
          ))}
        </div>
      )}

      {isOpen && searchTerm.length > 0 && filteredMedicines.length === 0 && (
        <div
          ref={dropdownRef}
          className="absolute z-50 mt-1 w-full rounded-md border bg-popover p-2 text-popover-foreground shadow-md"
        >
          <div className="text-sm text-muted-foreground">No medicines found</div>
        </div>
      )}
    </div>
  )
}
