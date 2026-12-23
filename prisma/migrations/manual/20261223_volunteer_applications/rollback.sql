-- Removes the table migration.sql beside this file added.
--
-- YOU NORMALLY DO NOT NEED THIS. To undo a bad deploy, roll back the code only: older builds ignore
-- the table.
--
-- Roll the code back first. While a build with #263 is serving, dropping the table refuses every
-- volunteer application.
--
-- IT NEVER DELETES AN APPLICATION. If the table holds any, it stops with an error and changes nothing,
-- because they are the only copy. Export them, delete the rows on purpose, then run this again.
--
-- One DO block, so it is applied completely or not at all. Safe to re-run. If it stops with "canceling
-- statement due to lock timeout", nothing has changed: run it again.

DO $$ BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  PERFORM pg_advisory_xact_lock(4210771001);

  IF to_regclass('public.volunteer_applications') IS NOT NULL THEN
    -- Lock before looking: an application stored between the check and the DROP would be lost.
    LOCK TABLE "public"."volunteer_applications" IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM "public"."volunteer_applications") THEN
      RAISE EXCEPTION 'volunteer_applications still holds applications. Nothing was changed. See the header.';
    END IF;
    DROP TABLE "public"."volunteer_applications";
  END IF;
END $$;
