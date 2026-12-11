-- 💰 الملتقى العائلي: أسعار إضافية لكل غرفة (الخرجة العائلية، وجبة كبار، نشاط…) تُضاف إلى المبلغ الجملي للحجز
CREATE TABLE IF NOT EXISTS stay_extras (
  id SERIAL PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES stay_bookings(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  unit_price NUMERIC(10, 3) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  qty INTEGER NOT NULL DEFAULT 1 CHECK (qty > 0),
  amount NUMERIC(10, 3) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stay_extras_booking ON stay_extras (booking_id);
ALTER TABLE stay_extras ENABLE ROW LEVEL SECURITY;
