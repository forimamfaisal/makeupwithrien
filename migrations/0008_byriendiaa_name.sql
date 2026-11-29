-- Update the former default name without replacing a customized studio name.
UPDATE settings SET value = '"byriendiaa"'
WHERE key = 'businessName' AND value IN ('"Makeup with Rien"', '"Atelier Beauty"');
