-- Keep only Telegram's stable file identifier for duplicate voice-upload protection.
ALTER TABLE voice_transcript_reviews
ADD COLUMN voice_file_unique_id TEXT;
