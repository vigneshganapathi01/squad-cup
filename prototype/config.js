// Online mode: Supabase project URL and publishable (anon) key.
// The anon key is meant to be public; the database rules in supabase/schema.sql decide what visitors can see.
// Leave both empty to run the offline demo (data saved in this browser only).
window.SQUAD_CONFIG = {
  supabaseUrl: 'https://ltovogzztttbjrhgojhc.supabase.co',
  ocrUrl: 'https://squad-ocr-230767052980.asia-south1.run.app',   // OCR service address (ocr-service/), e.g. https://ocr.example.com. Empty = upload screenshots disabled
  supabaseKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx0b3ZvZ3p6dHR0YmpyaGdvamhjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM3MjQyMTMsImV4cCI6MjEwOTMwMDIxM30.EaSLhc0KKshi1QYH-Zx6KniJgKosP_vZQYh8tN8rkrQ'
};
