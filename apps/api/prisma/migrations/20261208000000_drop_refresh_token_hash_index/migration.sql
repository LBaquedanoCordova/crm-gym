-- El lookup de refresh tokens es por PK (sid, en el JWT) y la revocación de
-- familia por user_id (ya indexado). El índice sobre token_hash nunca se
-- consulta: se elimina para no penalizar las escrituras de la tabla.
DROP INDEX "refresh_tokens_token_hash_idx";
