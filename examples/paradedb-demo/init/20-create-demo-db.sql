-- The demo's database. It runs after the image's own 10_bootstrap_paradedb.sh, so it is copied from a template1 that already has vector and pg_search. pg_search is installed in schema paradedb, which the search path must find.
CREATE DATABASE demo;
ALTER DATABASE demo SET search_path TO "$user", public, paradedb;
