-- Configura soltanto credenziali sintetiche per due ruoli creati dall'immagine.
\getenv local_password POSTGRES_PASSWORD
ALTER ROLE supabase_auth_admin WITH PASSWORD :'local_password';
ALTER ROLE authenticator WITH PASSWORD :'local_password';
