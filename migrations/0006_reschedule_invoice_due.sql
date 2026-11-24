CREATE TRIGGER IF NOT EXISTS cap_rescheduled_invoice_due
AFTER UPDATE OF status ON booking_change_requests
WHEN OLD.status='pending' AND NEW.status='approved' AND NEW.kind='reschedule'
BEGIN
  UPDATE invoices SET due=MAX(date, NEW.proposed_date)
    WHERE booking_id=NEW.booking_id AND paid < amount AND due > NEW.proposed_date;
END;
