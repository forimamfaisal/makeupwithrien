DROP TRIGGER IF EXISTS cap_rescheduled_invoice_due;

CREATE TRIGGER cap_rescheduled_invoice_due
AFTER UPDATE OF status ON booking_change_requests
WHEN OLD.status='pending' AND NEW.status='approved' AND NEW.kind='reschedule'
BEGIN
  UPDATE invoices SET due=MAX(date, MIN(due, DATE(NEW.proposed_date, '-7 days')))
    WHERE booking_id=NEW.booking_id AND paid < amount;
END;
