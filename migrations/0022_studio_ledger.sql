ALTER TABLE bookings ADD COLUMN confirmation_exception TEXT;
ALTER TABLE bookings ADD COLUMN proof_returned_at TEXT;

CREATE TRIGGER booking_proof_returned AFTER DELETE ON invoice_proofs
BEGIN
  UPDATE bookings SET proof_returned_at=CURRENT_TIMESTAMP
  WHERE status='pending' AND id=(SELECT booking_id FROM invoices WHERE id=OLD.invoice_id AND paid=0);
END;

CREATE TABLE invoice_refunds (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  amount INTEGER NOT NULL CHECK(amount>0),
  date TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX refunds_invoice ON invoice_refunds(invoice_id);

CREATE TABLE studio_activity (
  id INTEGER PRIMARY KEY,
  invoice_id TEXT REFERENCES invoices(id) ON DELETE CASCADE,
  booking_id TEXT REFERENCES bookings(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX activity_invoice ON studio_activity(invoice_id);
CREATE INDEX activity_booking ON studio_activity(booking_id);

CREATE TRIGGER booking_activity AFTER UPDATE OF status,date,time,transport_fee,price ON bookings
WHEN OLD.status<>NEW.status OR OLD.date<>NEW.date OR OLD.time<>NEW.time
  OR OLD.transport_fee IS NOT NEW.transport_fee OR OLD.price<>NEW.price
BEGIN
  INSERT INTO studio_activity(booking_id,event,detail)
  VALUES(NEW.id,'Booking updated',json_object('status',NEW.status,'date',NEW.date,'time',NEW.time,
    'price',NEW.price,'transport',NEW.transport_fee,'exception',NEW.confirmation_exception));
END;

CREATE TRIGGER invoice_issued AFTER INSERT ON invoices
BEGIN
  INSERT INTO studio_activity(invoice_id,event,detail) VALUES(NEW.id,'Invoice created',json_object('amount',NEW.amount));
END;
CREATE TRIGGER invoice_edit BEFORE UPDATE OF client,description,amount,due,date,collaboration,breakdown,payment_mode ON invoices
WHEN OLD.client<>NEW.client OR OLD.description<>NEW.description OR OLD.amount<>NEW.amount
  OR OLD.due<>NEW.due OR OLD.date<>NEW.date OR OLD.collaboration IS NOT NEW.collaboration
  OR OLD.breakdown IS NOT NEW.breakdown OR OLD.payment_mode IS NOT NEW.payment_mode
BEGIN
  INSERT INTO studio_activity(invoice_id,event,detail)
  VALUES(OLD.id,'Previous invoice',json_object('id',OLD.id,'client',OLD.client,'date',OLD.date,'due',OLD.due,
    'description',OLD.description,'amount',OLD.amount,'paid',OLD.paid,'bank_details',OLD.bank_details,
    'payment_mode',OLD.payment_mode,'transport_fee',OLD.transport_fee,'breakdown',json(OLD.breakdown),
    'collaboration',json(OLD.collaboration)));
END;
CREATE TRIGGER invoice_state AFTER UPDATE OF cancelled_at,shared_at ON invoices
WHEN NEW.cancelled_at IS NOT OLD.cancelled_at OR NEW.shared_at IS NOT OLD.shared_at
BEGIN
  INSERT INTO studio_activity(invoice_id,event) VALUES(NEW.id,
    CASE WHEN NEW.cancelled_at IS NOT NULL THEN 'Invoice cancelled' ELSE 'WhatsApp draft opened' END);
END;
CREATE TRIGGER payment_received AFTER INSERT ON payments
BEGIN
  INSERT INTO studio_activity(invoice_id,event,detail)
  VALUES(NEW.invoice_id,'Payment recorded',json_object('amount',NEW.amount,'date',NEW.date));
END;
CREATE TRIGGER payment_corrected AFTER UPDATE OF voided_at ON payments
WHEN OLD.voided_at IS NULL AND NEW.voided_at IS NOT NULL
BEGIN
  INSERT INTO studio_activity(invoice_id,event,detail)
  VALUES(NEW.invoice_id,'Payment voided',json_object('amount',NEW.amount,'reason',NEW.void_reason));
END;
CREATE TRIGGER refund_recorded AFTER INSERT ON invoice_refunds
BEGIN
  INSERT INTO studio_activity(invoice_id,event,detail)
  VALUES(NEW.invoice_id,'Refund recorded',json_object('amount',NEW.amount,'date',NEW.date,'reason',NEW.reason));
END;
