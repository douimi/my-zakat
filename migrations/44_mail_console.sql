-- Migration 44: the mail console, a mini-Outlook inside the admin.
--
-- The organisation's mailboxes (nhdieb@, info@, ...) stay where they are, at
-- Network Solutions. The console reads them over IMAP (inbox and sent folder)
-- into these tables, and sends through Resend, appending a copy of every sent
-- message to the mailbox's own Sent folder so Outlook and phones stay in step.
--
--   mailboxes            one row per connected address; the IMAP password is
--                        encrypted with a key derived from SECRET_KEY.
--   mail_folder_states   how far each folder has been read (UIDVALIDITY + UID).
--   mail_threads         a conversation, with what staff need to track it:
--                        who spoke last, unread count, done, follow-up date.
--   mail_messages        each message, its bodies and attachment list. The
--                        attachment bytes stay on the server and are fetched
--                        on demand.
--
-- Additive and idempotent. Applied automatically by scripts/migrate.sh.

CREATE TABLE IF NOT EXISTS mailboxes (
    id                  SERIAL PRIMARY KEY,
    email               VARCHAR(255)  NOT NULL UNIQUE,
    display_name        VARCHAR(200),
    signature           TEXT,
    imap_host           VARCHAR(255)  NOT NULL,
    imap_port           INTEGER       NOT NULL DEFAULT 993,
    imap_username       VARCHAR(255)  NOT NULL,
    imap_password_enc   TEXT          NOT NULL,
    inbox_folder        VARCHAR(255)  NOT NULL DEFAULT 'INBOX',
    sent_folder         VARCHAR(255),
    import_since        DATE          NOT NULL,
    is_active           BOOLEAN       NOT NULL DEFAULT TRUE,
    last_sync_at        TIMESTAMP,
    last_sync_error     TEXT,
    sync_started_at     TIMESTAMP,
    created_at          TIMESTAMP     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mail_folder_states (
    mailbox_id          INTEGER       NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    folder              VARCHAR(255)  NOT NULL,
    uidvalidity         BIGINT,
    last_uid            BIGINT        NOT NULL DEFAULT 0,
    PRIMARY KEY (mailbox_id, folder)
);

CREATE TABLE IF NOT EXISTS mail_threads (
    id                  SERIAL PRIMARY KEY,
    mailbox_id          INTEGER       NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    subject             TEXT,
    subject_key         VARCHAR(255),
    counterpart_email   VARCHAR(255),
    counterpart_name    VARCHAR(255),
    last_message_at     TIMESTAMP,
    last_direction      VARCHAR(3),
    message_count       INTEGER       NOT NULL DEFAULT 0,
    unread_count        INTEGER       NOT NULL DEFAULT 0,
    snippet             TEXT,
    is_closed           BOOLEAN       NOT NULL DEFAULT FALSE,
    follow_up_at        TIMESTAMP,
    created_at          TIMESTAMP     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP     NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mail_threads_mailbox_last ON mail_threads (mailbox_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_mail_threads_subject_key ON mail_threads (mailbox_id, subject_key, counterpart_email);

CREATE TABLE IF NOT EXISTS mail_messages (
    id                  SERIAL PRIMARY KEY,
    mailbox_id          INTEGER       NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    thread_id           INTEGER       NOT NULL REFERENCES mail_threads(id) ON DELETE CASCADE,
    folder              VARCHAR(255),
    uid                 BIGINT,
    message_id          TEXT,
    in_reply_to         TEXT,
    references_header   TEXT,
    direction           VARCHAR(3)    NOT NULL,
    from_email          VARCHAR(255),
    from_name           VARCHAR(255),
    to_addrs            JSONB         NOT NULL DEFAULT '[]'::jsonb,
    cc_addrs            JSONB         NOT NULL DEFAULT '[]'::jsonb,
    reply_to_addrs      JSONB         NOT NULL DEFAULT '[]'::jsonb,
    subject             TEXT,
    sent_at             TIMESTAMP,
    snippet             VARCHAR(300),
    body_text           TEXT,
    body_html           TEXT,
    attachments         JSONB         NOT NULL DEFAULT '[]'::jsonb,
    is_read             BOOLEAN       NOT NULL DEFAULT FALSE,
    outbox_id           INTEGER       REFERENCES email_outbox(id) ON DELETE SET NULL,
    sent_by_user_id     INTEGER       REFERENCES users(id) ON DELETE SET NULL,
    created_at          TIMESTAMP     NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mail_messages_thread ON mail_messages (thread_id, sent_at);
CREATE INDEX IF NOT EXISTS idx_mail_messages_message_id ON mail_messages (mailbox_id, message_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_mail_messages_uid
    ON mail_messages (mailbox_id, folder, uid) WHERE uid IS NOT NULL;

SELECT 'Migration 44 completed successfully!' as message;
