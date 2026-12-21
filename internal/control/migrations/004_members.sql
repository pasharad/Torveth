ALTER TABLE members DROP CONSTRAINT members_role_check;
ALTER TABLE members ADD CHECK(role IN ('owner','editor','viewer','removed'));
