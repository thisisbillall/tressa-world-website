-- Table booking hours (any 15-minute time in the window):
--   Soul (restaurant), The Sky (rooftop): 11:00 AM to 12:00 AM (24:00)
--   Unwind (bar):                         11:00 AM to 11:00 PM
-- Same as setting Open at / Close at in /admin/booking-config. Safe to run twice.
--   node scripts/run-migration.mjs sql/026_booking_hours.sql

UPDATE booking_config
   SET start_hhmm = '11:00',
       end_hhmm   = '24:00'
 WHERE venue IN ('restaurant', 'rooftop');

UPDATE booking_config
   SET start_hhmm = '11:00',
       end_hhmm   = '23:00'
 WHERE venue = 'bar';
