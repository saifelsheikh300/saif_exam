/**
 * Saif Exam — Public Frontend Configuration
 * SECURITY: Contains ONLY public Supabase URL and public publishable/anon key.
 * NEVER place service_role keys or AI provider API keys in this file!
 */
export const APP_CONFIG = {
  appName: 'Saif Exam',
  appNameAr: 'منصة سيف التعليمية',
  version: '1.0.0',
  supabaseUrl: 'https://cdcuehzzxsmgjplpyaic.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNkY3VlaHp6eHNtZ2pwbHB5YWljIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc5NDY3MjIsImV4cCI6MjExMzUyMjcyMn0.j_-MflvuznbB0HcP-Y8l8R4bDhNvEsgZtYCUVKlleVQ',
  defaultLanguage: 'ar',
  defaultDirection: 'rtl',
  storageBucket: 'study-materials',
  maxUploadBytes: 25 * 1024 * 1024, // 25 MB
  allowedMimeTypes: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain',
    'text/csv',
    'text/markdown',
    'image/jpeg',
    'image/png',
    'image/webp',
  ],
  edgeFunctions: {
    generateExam: 'ai-generate-exam',
    gradeAnswer: 'ai-grade-answer',
    analyzeSource: 'ai-analyze-source',
    validateQuestion: 'ai-validate-question',
    providerHealthCheck: 'provider-health-check',
  },
};
