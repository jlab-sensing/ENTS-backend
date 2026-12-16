# ENTS Backend Changelog

All notable changes to this project will be documented in this file.

## Adding an entry

Don't edit this file directly. Each PR adds a small file in `changelog.d/` named `<PR or issue number>.<type>.md` with a one line description, for example `changelog.d/912.chore.md`. Use `+<short-name>.<type>.md` if there is no number.

`type` can be one of the following:

- `chore`: Small one off task.
- `fix`: Fixing an created issue.
- `feat`: Adding new features.
- `hotfix`: Fixing urgent breaks of functionality.

Install towncrier with `pip install towncrier`. You can also run `towncrier create 912.chore.md --content "Description of the change"`.

To compile the fragments into this file run `towncrier build --version YYYY-MM-DD`. It adds them under that heading and deletes the fragment files.

---

## Log

<!-- towncrier release notes start -->

### Earlier

- [2026-12-13] fix: an invalid `resample` value on the data endpoints now returns 400 instead of 500 [#927](https://github.com/jlab-sensing/ENTS-backend/issues/927)
- [2026-12-13] feat: add `/tools/protobuf` page and `POST /api/proto/decode` endpoint for decoding ENTS measurement protobuf payloads [#917](https://github.com/jlab-sensing/ENTS-backend/issues/917)
- [2026-12-11] feat: add JSON text input mode for cell metadata [#893](https://github.com/jlab-sensing/ENTS-backend/issues/893)
- [2026-12-11] fix: dev compose waits for postgres to be healthy before running migrations, and for migrations to finish before starting the backend [#919](https://github.com/jlab-sensing/ENTS-backend/issues/919)
- [2026-12-11] fix: fallback to generic POWER_VOLTAGE and POWER_CURRENT sensor rows for derived power equations when legacy power_data lacks timestamps [#877](https://github.com/jlab-sensing/ENTS-backend/pull/877)
- [2026-12-10] chore: backend tests drop their tables after each test module, and the outdated FIXMEs in `conftest.py` are removed [#722](https://github.com/jlab-sensing/ENTS-backend/issues/722)
- [2026-12-10] fix: the landing page statistics load on large databases, using PostgreSQL's row estimate for big data tables instead of an exact count [#911](https://github.com/jlab-sensing/ENTS-backend/issues/911)
- [2026-12-10] feat: add a dashboard button that moves the date range up to now, to fetch the latest data [#208](https://github.com/jlab-sensing/ENTS-backend/issues/208)
- [2026-12-09] feat: add API key copy button [#889](https://github.com/jlab-sensing/ENTS-backend/issues/889)
- [2026-12-05] fix: `POST /api/cell/` now requires authentication and sets the cell owner from the authenticated user instead of the `userEmail` in the request body [#721](https://github.com/jlab-sensing/ENTS-backend/issues/721)
- [2026-12-05] fix: sensor uploads that cannot be decoded now return 400 with an error message instead of 500 [#498](https://github.com/jlab-sensing/ENTS-backend/issues/498)
- [2026-12-05] feat: log the raw hex payload and decoded measurement of every sensor upload to help debug upload errors [#603](https://github.com/jlab-sensing/ENTS-backend/issues/603)
- [2026-12-04] fix: CSV export includes data for every selected cell sharing a sensor type, instead of only the first [#842](https://github.com/jlab-sensing/ENTS-backend/issues/842)
- [2026-12-03] fix: require a login token or API key to change a cell's tags (`POST /api/cell/<id>/tags`, `PUT` and `DELETE /api/cell/<id>/tags/<tag_id>`) [#728](https://github.com/jlab-sensing/ENTS-backend/issues/728)
- [2026-11-30] fix: hidden legend labels now stay hidden when entering and leaving the fullscreen chart [#415](https://github.com/jlab-sensing/ENTS-backend/issues/415)
- [2026-11-23] feat: add `GET /api/cell/<cell_id>/statistics` returning count, min, max, mean, median, std and latest value for each measurement of a cell [#874](https://github.com/jlab-sensing/ENTS-backend/issues/874)
- [2026-10-30] feat: add platform statistics section to landing page [#855](https://github.com/jlab-sensing/ENTS-backend/pull/855)
- [2026-11-11] fix: dashboard zoom tool selects a rectangle on both axes, and zoom in/out anchor on the most recent data point [#848](https://github.com/jlab-sensing/ENTS-backend/issues/848)
- [2026-11-09] feat: remove Join EUI and App Key from logger creation; read TTN_JOIN_EUI/TTN_APP_KEY from .env [#851](https://github.com/jlab-sensing/ENTS-backend/issues/851)
- [2026-11-05] fix: dashboard Export to CSV button no longer shows DOWNLOADING before it is pressed, is greyed out when the selected cells have no data, and turns green while a download is in progress [#849](https://github.com/jlab-sensing/ENTS-backend/issues/849)
- [2026-11-03] fix: logger name field is no longer marked as an error when the Add Logger modal opens [#850](https://github.com/jlab-sensing/ENTS-backend/issues/850)
- [2026-10-20] fix: remove stale dashboard sensor panels and layout URL entries when a selected cell is removed [#837](https://github.com/jlab-sensing/ENTS-backend/issues/837)
- [2026-09-29] feat: ttn devices are forced deleted on logger delete [#621](https://github.com/jlab-sensing/ENTS-backend/pull/621)
- [2026-09-29] chore: updated psycopg to version 3 [#835](https://github.com/jlab-sensing/ENTS-backend/issues/835)
- [2026-09-29] fix: fetch data for same sensor type [#827](https://github.com/jlab-sensing/ENTS-backend/pull/827)
- [2026-06-11] chore: updated ci actions [#774](https://github.com/jlab-sensing/ENTS-backend/pull/774)
- [2026-05-24] feature: added /api/apikey/ endpoint for apikey retrieval, creation, and deletion. Updated auth guarded endpoints to accept JWT or API keys.
- [2026-05-08] feature: Added /cell/id/sensors endpoint to query sensors associated with each cell [760](https://github.com/jlab-sensing/ENTS-backend/pull/760)
- [2026-04-16] feature: added a clear all cells button to cell selection
- [2026-04-16] fix: removed two scrollbars from dashboard, made power datapoints display as V and A, made data not truncate as often
- [2026-03-30] fix: added test decorators to resolve lack of "TTN_API_KEY" on fork PR's. removed k6 from github actions. changed github action to utilize env-import.py as opposeed to directly accessing s3 bucket for env variables. [#736](https://github.com/jlab-sensing/ENTS-backend/pull/736)
- [2026-03-23] fix: increase fallback SECRET_KEY length to resolve PyJWT InsecureKeyLengthWarning [#682](https://github.com/jlab-sensing/ENTS-backend/pull/682)
- [2026-03-12] fix: safely catch PyJWT DecodeErrors and remove log spam for invalid tokens [#683](https://github.com/jlab-sensing/ENTS-backend/pull/683)
- [2026-03-12] hotfix: linted AddCellModal, ensured functionality of D10 charts, and added flags to github action pytest for logging [#703](https://github.com/jlab-sensing/ENTS-backend/pull/703)
- [2026-03-12] hotfix: Resolve global frontend linting failure in AddCellModal [#709](https://github.com/jlab-sensing/ENTS-backend/pull/709)
- [2026-03-10] chore: Enable tests on external PRs [#701](https://github.com/jlab-sensing/ENTS-backend/pull/701)
- [2026-03-10] chore: Setup development server action [#696](https://github.com/jlab-sensing/ENTS-backend/pull/696)
- [2026-03-10] hotfix: Fixed import errors [#698](https://github.com/jlab-sensing/ENTS-backend/pull/698)
- [2026-03-05] chore: remove deprecated import_example_data script and update docs to use ents CLI [#665](https://github.com/jlab-sensing/ENTS-backend/pull/665)
- [2026-03-05] fix: Temp removed "Export to CSV option" hotfix [#671](https://github.com/jlab-sensing/ENTS-backend/pull/671)
- [2026-03-21] fix: Fixed non-deterministic two-week date range fallback bug [#713](https://github.com/jlab-sensing/ENTS-backend/pull/713)
