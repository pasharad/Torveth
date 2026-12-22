ALTER TABLE versions ADD COLUMN config jsonb NOT NULL DEFAULT '{}'
    CHECK(jsonb_typeof(config) = 'object');
