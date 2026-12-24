import { useState } from 'react'

// A password box with Show/Hide, so a long one can be checked instead of typed
// twice.
export default function PasswordInput({ className, ...props }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="relative">
      <input {...props} type={shown ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} className={`${className} pr-16`} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 px-4 text-[12px] text-text-muted hover:text-text-primary bg-transparent border-none cursor-pointer transition-colors"
      >
        {shown ? 'Hide' : 'Show'}
      </button>
    </div>
  )
}
