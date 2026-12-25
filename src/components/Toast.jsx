import { useEffect, useRef } from 'react'

const ERROR_PATTERN = /[✗✘❌⚠]/
const ERROR_DURATION = 8000
const DEFAULT_DURATION = 2400

export default function Toast({ message, onClose, duration }) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const isObject = message && typeof message === 'object'
  const text = isObject
    ? (message.show === false ? '' : String(message.message || ''))
    : (message || '')
  const isError = (isObject && message.type === 'error') || ERROR_PATTERN.test(text)
  const autoCloseMs = duration ?? (isError ? ERROR_DURATION : DEFAULT_DURATION)

  useEffect(() => {
    if (!text) return
    const timer = setTimeout(() => onCloseRef.current?.(), autoCloseMs)
    return () => clearTimeout(timer)
  }, [text, autoCloseMs])

  if (!text) return null
  return (
    <div
      className={'toast' + (isError ? ' toast-error' : '')}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span>{text}</span>
      {onClose && (
        <button
          type="button"
          className="toast-close"
          onClick={() => onCloseRef.current?.()}
          aria-label="关闭提示"
        >
          ✕
        </button>
      )}
    </div>
  )
}
