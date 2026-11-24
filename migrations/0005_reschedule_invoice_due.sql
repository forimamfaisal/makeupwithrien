ALTER TABLE booking_change_requests ADD COLUMN reschedule_invoice_due TEXT;

CREATE TRIGGER update_rescheduled_invoice_due
AFTER UPDATE OF status ON booking_change_requests
WHEN OLD.status='pending' AND NEW.status='approved' AND NEW.kind='reschedule'
  AND NEW.reschedule_invoice_due IS NOT NULL
BEGIN
  UPDATE invoices SET due=NEW.reschedule_invoice_due
    WHERE booking_id=NEW.booking_id AND paid < amount;
END;
