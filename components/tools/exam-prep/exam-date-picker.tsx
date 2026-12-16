"use client"

import { useState } from "react"

import { DatePicker } from "@/components/ui/date-picker"
import { formatIsoLocalDate, parseIsoLocalDate } from "@/lib/dates/local-date"

interface ExamDatePickerProps {
  id: string
  name: string
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  placeholder?: string
  className?: string
  hasError?: boolean
  ariaDescribedBy?: string
}

export function ExamDatePicker({
  id,
  name,
  value,
  defaultValue = "",
  onValueChange,
  placeholder = "Choose an expected date",
  className,
  hasError = false,
  ariaDescribedBy,
}: ExamDatePickerProps) {
  if (value !== undefined) {
    return (
      <ControlledExamDatePicker
        id={id}
        name={name}
        value={value}
        onValueChange={onValueChange}
        placeholder={placeholder}
        className={className}
        hasError={hasError}
        ariaDescribedBy={ariaDescribedBy}
      />
    )
  }

  return (
    <ExamDatePickerInput
      key={defaultValue}
      id={id}
      name={name}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      placeholder={placeholder}
      className={className}
      hasError={hasError}
      ariaDescribedBy={ariaDescribedBy}
    />
  )
}

function ControlledExamDatePicker({
  id,
  name,
  value,
  onValueChange,
  placeholder = "Choose an expected date",
  className,
  hasError = false,
  ariaDescribedBy,
}: Omit<ExamDatePickerProps, "value" | "defaultValue"> & { value: string }) {
  const selectedDate = parseIsoLocalDate(value)
  const formattedValue = selectedDate ? formatIsoLocalDate(selectedDate) : ""

  return (
    <div className="w-full min-w-0">
      <input
        id={`${id}-value`}
        type="hidden"
        name={name}
        value={formattedValue}
      />
      <DatePicker
        id={id}
        value={selectedDate}
        onValueChange={(date) =>
          onValueChange?.(date ? formatIsoLocalDate(date) : "")
        }
        invalid={hasError}
        ariaDescribedBy={ariaDescribedBy}
        placeholder={placeholder}
        className={className}
      />
    </div>
  )
}

function ExamDatePickerInput({
  id,
  name,
  defaultValue = "",
  onValueChange,
  placeholder = "Choose an expected date",
  className,
  hasError = false,
  ariaDescribedBy,
}: ExamDatePickerProps) {
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(() =>
    parseIsoLocalDate(defaultValue)
  )

  const formattedValue = selectedDate ? formatIsoLocalDate(selectedDate) : ""

  return (
    <div className="w-full min-w-0">
      <input
        id={`${id}-value`}
        type="hidden"
        name={name}
        value={formattedValue}
      />
      <DatePicker
        id={id}
        value={selectedDate}
        onValueChange={(date) => {
          setSelectedDate(date)
          onValueChange?.(date ? formatIsoLocalDate(date) : "")
        }}
        invalid={hasError}
        ariaDescribedBy={ariaDescribedBy}
        placeholder={placeholder}
        className={className}
      />
    </div>
  )
}
