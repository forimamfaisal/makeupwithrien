CREATE TRIGGER IF NOT EXISTS pdf_archived AFTER INSERT ON invoice_files
BEGIN
  INSERT INTO studio_activity(invoice_id,event) VALUES(NEW.invoice_id,NEW.kind || ' archived');
END;

CREATE TRIGGER IF NOT EXISTS tax_references_updated AFTER UPDATE OF collaboration ON invoices
WHEN json_extract(NEW.collaboration,'$.taxRefs') IS NOT json_extract(OLD.collaboration,'$.taxRefs')
BEGIN
  INSERT INTO studio_activity(invoice_id,event) VALUES(NEW.id,'Tax references updated');
END;

-- Verification inserts the payment before updating the balance clears the proof.
CREATE TRIGGER IF NOT EXISTS transfer_verified AFTER INSERT ON payments
WHEN EXISTS (SELECT 1 FROM invoice_proofs WHERE invoice_id=NEW.invoice_id
  AND reported_amount=NEW.amount AND reported_date=NEW.date)
BEGIN
  INSERT INTO studio_activity(invoice_id,event,detail)
  VALUES(NEW.invoice_id,'Transfer verified',json_object('amount',NEW.amount,'date',NEW.date));
END;
