import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { useEffect, useRef } from 'react'
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp'

/**
 * The 6-digit authenticator code. `onComplete` fires on the sixth digit.
 * It is disabled while a code is checked, which drops focus; it takes focus back when enabled
 * again, so after a wrong code the user can type the next one straight away.
 */
export function CodeInput({
  id,
  value,
  onChange,
  onComplete,
  disabled,
  autoFocus = true,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  onComplete?: (value: string) => void
  disabled?: boolean
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!disabled && autoFocus) ref.current?.focus()
  }, [disabled, autoFocus])

  return (
    <InputOTP
      ref={ref}
      id={id}
      maxLength={6}
      pattern={REGEXP_ONLY_DIGITS}
      value={value}
      onChange={onChange}
      onComplete={onComplete}
      disabled={disabled}
      autoFocus={autoFocus}
      containerClassName="justify-center"
    >
      <InputOTPGroup className="*:data-[slot=input-otp-slot]:size-11 *:data-[slot=input-otp-slot]:text-lg">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <InputOTPSlot key={i} index={i} />
        ))}
      </InputOTPGroup>
    </InputOTP>
  )
}
