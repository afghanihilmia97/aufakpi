-- Add Fonnte device management metadata columns to whatsapp_devices
ALTER TABLE public.whatsapp_devices
  ADD COLUMN IF NOT EXISTS device_token TEXT,
  ADD COLUMN IF NOT EXISTS connection_status VARCHAR(30) NOT NULL DEFAULT 'disconnected',
  ADD COLUMN IF NOT EXISTS fonnte_package VARCHAR(120),
  ADD COLUMN IF NOT EXISTS fonnte_quota VARCHAR(120),
  ADD COLUMN IF NOT EXISTS fonnte_expired VARCHAR(120),
  ADD COLUMN IF NOT EXISTS fonnte_messages INTEGER,
  ADD COLUMN IF NOT EXISTS webhook_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_status_checked_at TIMESTAMPTZ;
