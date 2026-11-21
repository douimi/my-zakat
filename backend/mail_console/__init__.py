"""The mail console: the organisation's mailboxes inside the admin.

The mailboxes live at Network Solutions and keep working in Outlook and on
phones. The console only reads them and writes into them:

  imap.py    the IMAP connection (read folders, mark read, append to Sent)
  parse.py   one raw RFC 822 message -> the fields we store
  sync.py    import new messages and group them into conversations
  send.py    compose a message, send it through Resend, copy it to Sent
  crypto.py  the mailbox passwords, encrypted at rest

A conversation's state is derived, never typed in: who spoke last says whether
it is waiting on us ("needs reply") or on them ("awaiting reply"); staff only
add "done" and a follow-up date.
"""
