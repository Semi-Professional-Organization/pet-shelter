-- Read-only check of migration.sql beside this file. Paste all of it and run it, any time after
-- migration.sql. It changes nothing.
--
-- Expect exactly one row:
--
--     item | expected            | actual
--     OK   | 45 things expected  | 45 match, 0 differ
--
-- Anything else starts with WRONG and lists one row per difference. Then do not merge: it means an
-- object with one of these names was already there, and IF NOT EXISTS kept it. Before migration.sql
-- it says WRONG, 0 match.
--
-- `npm run db:check-drift` is the wider check. This one needs no checkout of the step 2 branch, and
-- sees things that one does not: a partial or invalid index, row security, another owner.

WITH expected(item, definition) AS (VALUES
  ('table auth_accounts',                       'ordinary table, owned by the owner of users'),
  ('table auth_sessions',                       'ordinary table, owned by the owner of users'),
  ('table auth_verifications',                  'ordinary table, owned by the owner of users'),
  ('column users.emailVerified',                'boolean, not null, default false'),
  ('column users.image',                        'text'),
  ('column auth_sessions.id',                   'text, not null'),
  ('column auth_sessions.userId',               'text, not null'),
  ('column auth_sessions.token',                'text, not null'),
  ('column auth_sessions.expiresAt',            'timestamp(3) without time zone, not null'),
  ('column auth_sessions.ipAddress',            'text'),
  ('column auth_sessions.userAgent',            'text'),
  ('column auth_sessions.createdAt',            'timestamp(3) without time zone, not null, default CURRENT_TIMESTAMP'),
  ('column auth_sessions.updatedAt',            'timestamp(3) without time zone, not null'),
  ('column auth_accounts.id',                   'text, not null'),
  ('column auth_accounts.userId',               'text, not null'),
  ('column auth_accounts.accountId',            'text, not null'),
  ('column auth_accounts.providerId',           'text, not null'),
  ('column auth_accounts.password',             'text'),
  ('column auth_accounts.accessToken',          'text'),
  ('column auth_accounts.refreshToken',         'text'),
  ('column auth_accounts.idToken',              'text'),
  ('column auth_accounts.accessTokenExpiresAt', 'timestamp(3) without time zone'),
  ('column auth_accounts.refreshTokenExpiresAt','timestamp(3) without time zone'),
  ('column auth_accounts.scope',                'text'),
  ('column auth_accounts.createdAt',            'timestamp(3) without time zone, not null, default CURRENT_TIMESTAMP'),
  ('column auth_accounts.updatedAt',            'timestamp(3) without time zone, not null'),
  ('column auth_verifications.id',              'text, not null'),
  ('column auth_verifications.identifier',      'text, not null'),
  ('column auth_verifications.value',           'text, not null'),
  ('column auth_verifications.expiresAt',       'timestamp(3) without time zone, not null'),
  ('column auth_verifications.createdAt',       'timestamp(3) without time zone, not null, default CURRENT_TIMESTAMP'),
  ('column auth_verifications.updatedAt',       'timestamp(3) without time zone, not null'),
  ('index auth_sessions_pkey',                  'CREATE UNIQUE INDEX auth_sessions_pkey ON public.auth_sessions USING btree (id)'),
  ('index auth_sessions_token_key',             'CREATE UNIQUE INDEX auth_sessions_token_key ON public.auth_sessions USING btree (token)'),
  ('index auth_sessions_userId_idx',            'CREATE INDEX "auth_sessions_userId_idx" ON public.auth_sessions USING btree ("userId")'),
  ('index auth_accounts_pkey',                  'CREATE UNIQUE INDEX auth_accounts_pkey ON public.auth_accounts USING btree (id)'),
  ('index auth_accounts_providerId_accountId_key', 'CREATE UNIQUE INDEX "auth_accounts_providerId_accountId_key" ON public.auth_accounts USING btree ("providerId", "accountId")'),
  ('index auth_accounts_userId_idx',            'CREATE INDEX "auth_accounts_userId_idx" ON public.auth_accounts USING btree ("userId")'),
  ('index auth_verifications_pkey',             'CREATE UNIQUE INDEX auth_verifications_pkey ON public.auth_verifications USING btree (id)'),
  ('index auth_verifications_identifier_idx',   'CREATE INDEX auth_verifications_identifier_idx ON public.auth_verifications USING btree (identifier)'),
  ('constraint auth_sessions_pkey',             'auth_sessions: PRIMARY KEY (id)'),
  ('constraint auth_sessions_userId_fkey',      'auth_sessions: FOREIGN KEY ("userId") REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE'),
  ('constraint auth_accounts_pkey',             'auth_accounts: PRIMARY KEY (id)'),
  ('constraint auth_accounts_userId_fkey',      'auth_accounts: FOREIGN KEY ("userId") REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE'),
  ('constraint auth_verifications_pkey',        'auth_verifications: PRIMARY KEY (id)')
), rel AS (
  SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'
), auth AS (
  SELECT * FROM rel WHERE relname IN ('auth_sessions', 'auth_accounts', 'auth_verifications')
), actual(item, definition) AS (
  SELECT 'table ' || t.relname,
         CASE WHEN t.relkind = 'r' AND t.relpersistence = 'p' THEN 'ordinary table' ELSE 'kind ' || t.relkind::text || t.relpersistence::text END
         || CASE WHEN t.relrowsecurity THEN ', row security on' ELSE '' END
         || CASE WHEN t.relowner = (SELECT relowner FROM rel WHERE relname = 'users') THEN ', owned by the owner of users' ELSE ', owned by ' || pg_get_userbyid(t.relowner) END
    FROM auth t
  UNION ALL
  SELECT 'column ' || t.relname || '.' || a.attname,
         format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ', not null' ELSE '' END
         || coalesce(', default ' || pg_get_expr(d.adbin, d.adrelid), '')
    FROM rel t JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
   WHERE t.oid IN (SELECT oid FROM auth) OR (t.relname = 'users' AND a.attname IN ('emailVerified', 'image'))
  UNION ALL
  SELECT 'index ' || i.relname, pg_get_indexdef(i.oid) || CASE WHEN x.indisvalid THEN '' ELSE ' (INVALID)' END
    FROM pg_index x JOIN rel i ON i.oid = x.indexrelid
   WHERE x.indrelid IN (SELECT oid FROM auth) OR 'index ' || i.relname IN (SELECT e.item FROM expected e)
  UNION ALL
  SELECT 'constraint ' || k.conname, t.relname || ': ' || replace(pg_get_constraintdef(k.oid), 'public.', '')
    FROM pg_constraint k JOIN auth t ON t.oid = k.conrelid WHERE k.contype <> 'n'
), compared AS (
  SELECT item, e.definition AS expected, a.definition AS actual,
         e.definition IS NOT DISTINCT FROM a.definition AS ok
    FROM expected e FULL JOIN actual a USING (item)
)
SELECT item, expected, actual FROM (
  SELECT 0 AS n, CASE WHEN bool_and(ok) THEN 'OK' ELSE 'WRONG' END AS item,
         count(expected) || ' things expected' AS expected,
         count(*) FILTER (WHERE ok) || ' match, ' || count(*) FILTER (WHERE NOT ok) || ' differ' AS actual
    FROM compared
  UNION ALL
  SELECT 1, item, coalesce(expected, '(should not exist)'), coalesce(actual, '(missing)') FROM compared WHERE NOT ok
) r ORDER BY n, item;
