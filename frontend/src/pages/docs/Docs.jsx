import { React, useEffect } from 'react';
import PropTypes from 'prop-types';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Box, Button, Container, Divider, Grid, Stack, Typography } from '@mui/material';
import TopNav from '../../components/TopNav.jsx';
import LandingFooter from '../../components/LandingFooter.jsx';
import Link from '@mui/material/Link';

function AnchorLink({ href, children }) {
  return (
    <Button
      component='a'
      href={href}
      sx={{
        textTransform: 'none',
        color: '#111827',
        px: 1.25,
        '&:hover': { backgroundColor: 'rgba(0,0,0,0.04)' },
      }}
    >
      {children}
    </Button>
  );
}

AnchorLink.propTypes = {
  href: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};

const HARDWARE_QUICKSTART_URL = 'https://github.com/jlab-sensing/ENTS-node-firmware/blob/main/docs/quickstart.md';
const LOCAL_UPLOAD_URL =
  'https://github.com/jlab-sensing/ENTS-backend/blob/main/docs/quickstart.md#4-uploading-to-local-instance-of-ents-backend';

function Docs() {
  const location = useLocation();

  // The router does not scroll to the hash when arriving from another route
  useEffect(() => {
    if (location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
  }, [location]);

  // The board firmware uploads over plain HTTP only, even if this page is served over HTTPS
  const uploadUrl = `http://${window.location.host}/api/sensor/`;

  return (
    <Box
      sx={{
        width: '100vw',
        position: 'relative',
        background: '#FFFFFF',
        // Keep linked sections clear of the sticky nav
        '& [id]': { scrollMarginTop: '96px' },
      }}
    >
      <TopNav />

      <Container maxWidth='lg' sx={{ py: { xs: 4, md: 6 } }}>
        <Box sx={{ textAlign: 'center', mb: { xs: 3, md: 4 } }}>
          <Typography variant='h3' component='h1' sx={{ fontWeight: 900, color: '#0F172A' }}>
            EnTS Documentation
          </Typography>
        </Box>

        {/* Page quick links */}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 0,
            border: '1px solid #E5E7EB',
            borderRadius: '999px',
            p: 0.5,
            mb: { xs: 4, md: 6 },
          }}
        >
          <AnchorLink href='#overview'>Overview</AnchorLink>
          <Divider orientation='vertical' flexItem sx={{ mx: 0.5, borderColor: '#E5E7EB' }} />
          <AnchorLink href='#hardware'>Hardware Guide</AnchorLink>
          <Divider orientation='vertical' flexItem sx={{ mx: 0.5, borderColor: '#E5E7EB' }} />
          <AnchorLink href='#frontend'>Frontend</AnchorLink>
          <Divider orientation='vertical' flexItem sx={{ mx: 0.5, borderColor: '#E5E7EB' }} />
          <AnchorLink href='#backend'>Backend</AnchorLink>
          <Divider orientation='vertical' flexItem sx={{ mx: 0.5, borderColor: '#E5E7EB' }} />
          <AnchorLink href='#schema'>Function</AnchorLink>
        </Box>

        {/* Overview */}
        <Box id='overview' sx={{ mb: { xs: 4, md: 6 } }}>
          <Typography variant='h5' sx={{ fontWeight: 800, mb: 1 }}>
            Overview
          </Typography>
          <Typography variant='body1' sx={{ color: '#374151' }}>
            DirtViz is an open-source platform for visualizing environmental sensor networks. It combines a modern React
            frontend with a Python backend and a relational database to stream, store, and visualize sensor data in real
            time.
          </Typography>
        </Box>

        {/* Hardware guide */}
        <Box id='hardware' sx={{ mb: { xs: 4, md: 6 } }}>
          <Typography variant='h5' sx={{ fontWeight: 800, mb: 1 }}>
            Getting started with the hardware
          </Typography>
          <Typography variant='body1' sx={{ color: '#374151' }}>
            How to add an EnTS board to DirtViz. The board needs firmware on it first. For flashing, wiring and other
            board details, see the{' '}
            <Link href={HARDWARE_QUICKSTART_URL} target='_blank' rel='noopener'>
              hardware quickstart
            </Link>
            .
          </Typography>

          <ol style={{ margin: '12px 0 0 20px', color: '#374151' }}>
            <li>
              <b>Sign in.</b> Use <b>Sign in</b> in the top menu, then open <b>Profile</b>.
            </li>
            <li>
              <b>Register the logger.</b> The logger is your board. On your{' '}
              <Link component={RouterLink} to='/profile/loggers'>
                Loggers
              </Link>{' '}
              page, click the + icon, enter a <b>Logger Name</b> and set <b>Logger Type</b> to <b>EnTS</b>. The{' '}
              <b>Device EUI</b> is only needed for LoRaWAN and cannot be added later. The board&apos;s configuration
              page (step 4) shows it under <b>ENTS Identity Information</b>. Without it, click <b>Continue</b> when
              asked. Note the <b>Logger ID</b> shown in the table.
            </li>
            <li>
              <b>Create a cell.</b> A cell groups the readings from one place or experiment. On your{' '}
              <Link component={RouterLink} to='/profile/cells'>
                Cells
              </Link>{' '}
              page, click the + icon and fill in <b>Cell Name</b>, <b>Location</b>, <b>Latitude</b> and <b>Longitude</b>
              . Note the <b>Cell ID</b> shown in the table.
            </li>
            <li id='setup'>
              <b>Configure the board.</b> Power the board and connect your computer to its WiFi network, named{' '}
              <code>ents-</code> followed by 8 characters, such as <code>ents-05471EA7</code>. The default password is
              in the{' '}
              <Link
                href={`${HARDWARE_QUICKSTART_URL}#6-use-the-wifi-userconfig-to-set-device-parameters`}
                target='_blank'
                rel='noopener'
              >
                hardware quickstart
              </Link>
              . Open{' '}
              <Link href='http://192.168.4.1/' target='_blank' rel='noopener'>
                http://192.168.4.1/
              </Link>{' '}
              and enter:
              <ul>
                <li>
                  <b>Logger ID</b> and <b>Default Cell ID</b>: the two IDs you noted.
                </li>
                <li>
                  <b>Upload Method</b>: WiFi is the easiest to start with. LoRa needs a LoRaWAN gateway and a logger
                  registered with its Device EUI.
                </li>
                <li>
                  <b>Upload Interval</b>: 60 seconds or more is recommended.
                </li>
                <li>
                  The sensors attached to the board. The ADS1219 voltage and current sensors also need the calibration
                  values described on that page.
                </li>
                <li>
                  <b>WiFi SSID</b> and <b>WiFi Password</b>: the network the board should upload through.
                </li>
                <li>
                  <b>API Endpoint URL</b>: <code>{uploadUrl}</code>. If you run DirtViz on your own computer, use its{' '}
                  <Link href={LOCAL_UPLOAD_URL} target='_blank' rel='noopener'>
                    local IP address
                  </Link>{' '}
                  instead of <code>localhost</code>.
                </li>
              </ul>
            </li>
            <li>
              <b>Save and reset.</b> Click <b>Save Configuration</b> and wait about 15 seconds for the board to store
              it. Then press the RESET button next to the USB-C port so the board starts with the new settings.
            </li>
            <li>
              <b>Check the data.</b> Open the{' '}
              <Link component={RouterLink} to='/dashboard'>
                Dashboard
              </Link>{' '}
              and pick your cell in the <b>Cell</b> list. Readings should show up after the first upload.
            </li>
          </ol>

          <Typography variant='subtitle2' sx={{ fontWeight: 800, mt: 2, mb: 1 }}>
            Troubleshooting
          </Typography>
          <ul style={{ margin: 0, paddingLeft: 20, color: '#374151' }}>
            <li>
              <b>The board&apos;s WiFi network is missing:</b> it turns off after a few minutes with nobody connected.
              Press RESET and try again.
            </li>
            <li>
              <b>The board cannot join your WiFi:</b> use an open or WPA2 password network. Networks that need a
              username or a login page do not work.
            </li>
            <li>
              <b>No data on the dashboard:</b> check both IDs, and that the API Endpoint URL starts with{' '}
              <code>http://</code>. The board cannot upload over <code>https://</code>.
            </li>
          </ul>
        </Box>

        {/* Frontend */}
        <Box id='frontend' sx={{ mb: { xs: 4, md: 6 } }}>
          <Typography variant='h5' sx={{ fontWeight: 800, mb: 1 }}>
            Frontend
          </Typography>
          <Typography variant='body1' sx={{ color: '#374151', mb: 3 }}>
            The frontend is built with React and Vite, using Material UI for components, Chart.js for charts, and
            TanStack Query for data fetching/caching.
          </Typography>
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <Typography variant='subtitle2' sx={{ fontWeight: 800, mb: 1 }}>
                Structure
              </Typography>
              <Box
                component='pre'
                sx={{
                  m: 0,
                  p: 2,
                  background: '#F9FAFB',
                  border: '1px solid #E5E7EB',
                  borderRadius: 1,
                  overflow: 'auto',
                }}
              >
                {`frontend/
  src/
    components/        # Navbar, footer, shared UI
    pages/             # Home, Dashboard, Map, Profile, Docs
    charts/            # Chart.js wrappers & plugins
    services/          # API clients & auth
    auth/              # Auth context and hooks
`}
              </Box>
            </Grid>
            <Grid item xs={12} md={6}>
              <Typography variant='subtitle2' sx={{ fontWeight: 800, mb: 1 }}>
                Key Components
              </Typography>
              <ul style={{ margin: 0, paddingLeft: 20, color: '#374151' }}>
                <li>
                  <b>TopNav / Nav</b>: responsive navigation with auth.
                </li>
                <li>
                  <b>HeroStreamingPower</b>: animated, live-like power chart.
                </li>
                <li>
                  <b>Dashboard</b>: interactive charts and filters.
                </li>
              </ul>
            </Grid>
          </Grid>

          <Box sx={{ mt: 2 }}>
            <Typography variant='subtitle2' sx={{ fontWeight: 800, mb: 1 }}>
              Dashboard
            </Typography>
            <ul style={{ margin: 0, paddingLeft: 20, color: '#374151' }}>
              <li>
                Route: <code>/dashboard</code>; responsive layout built with Material UI Grid.
              </li>
              <li>
                Charts: components under <code>frontend/src/charts</code> (e.g., <code>VwcChart</code>,{' '}
                <code>TempChart</code>, <code>PwrChart</code>), powered by Chart.js.
              </li>
              <li>
                Data fetching: TanStack Query hooks using axios clients in <code>frontend/src/services</code>.
              </li>
              <li>
                Filters: tag/cell filters and date-range utilities in <code>hooks/useSmartDateRange.js</code>.
              </li>
              <li>UX: zoom/pan plugins, downsampling, and synchronized axes for multi-chart comparisons.</li>
              <li>
                Auth-aware: protected data routes require a valid access token; handled by <code>useAxiosPrivate</code>.
              </li>
            </ul>
          </Box>
        </Box>

        {/* Backend */}
        <Box id='backend' sx={{ mb: { xs: 4, md: 6 } }}>
          <Typography variant='h5' sx={{ fontWeight: 800, mb: 1 }}>
            Backend
          </Typography>
          <Typography variant='body1' sx={{ color: '#374151', mb: 2 }}>
            The backend (Python) exposes RESTful endpoints, manages authentication, and persists sensor readings. It
            uses SQLAlchemy ORM with Alembic migrations. Resources under <code>backend/api/resources</code> map to
            models in <code>backend/api/models</code>.
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <Typography variant='subtitle2' sx={{ fontWeight: 800, mb: 1 }}>
                Key Endpoints
              </Typography>
              <Box
                component='pre'
                sx={{
                  m: 0,
                  p: 2,
                  background: '#F9FAFB',
                  border: '1px solid #E5E7EB',
                  borderRadius: 1,
                  overflow: 'auto',
                }}
              >
                {`Coming Soon`}
              </Box>
            </Grid>
            <Grid item xs={12} md={6}>
              <Typography variant='subtitle2' sx={{ fontWeight: 800, mb: 1 }}>
                Environment Variables
              </Typography>
              <Box
                component='pre'
                sx={{
                  m: 0,
                  p: 2,
                  background: '#F9FAFB',
                  border: '1px solid #E5E7EB',
                  borderRadius: 1,
                  overflow: 'auto',
                }}
              >
                {`DATABASE_URL=postgresql://user:pass@localhost:5432/dirtviz
SECRET_KEY=change-me
TTN_API_KEY=optional-ttn-token
FLASK_ENV=production`}
              </Box>
            </Grid>
          </Grid>
          <Typography variant='caption' sx={{ color: '#6B7280', display: 'block', mt: 1 }}>
            See <code>backend/api/resources</code> and tests under <code>backend/tests</code> for specifics.
          </Typography>
        </Box>

        {/* Schema */}
        <Box id='schema' sx={{ mb: { xs: 4, md: 6 } }}>
          <Typography variant='h5' sx={{ fontWeight: 800, mb: 1 }}>
            Database Schema
          </Typography>
          <Typography variant='body1' sx={{ color: '#374151', mb: 2 }}>
            The ER diagram shows tables for users, sensors, loggers, cells, and time-series measurements.
          </Typography>
          <Box sx={{ border: '1px solid #E5E7EB', borderRadius: 1, p: 1, background: '#FFFFFF' }}>
            <img
              src='/assets/db.png'
              alt='Database schema diagram'
              style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 6 }}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <Box sx={{ display: 'none' }} />
          </Box>
        </Box>

        {/* How it works */}
        <Box id='how-it-works' sx={{ mb: { xs: 4, md: 6 } }}>
          <Typography variant='h5' sx={{ fontWeight: 800, mb: 1 }}>
            How It Works
          </Typography>
          <Typography variant='body1' sx={{ color: '#374151' }}>
            Data flows from field sensors through gateways to the backend API where it is validated and stored. The
            frontend queries the API to render dashboards and live visualizations.
          </Typography>
          <ol style={{ margin: '12px 0 0 20px', color: '#374151' }}>
            <li>Sensor devices publish readings (e.g., via LoRaWAN / TTN integration).</li>
            <li>Backend receives payloads, normalizes units, and writes to the database.</li>
            <li>Frontend fetches aggregated data and streams recent points to charts.</li>
          </ol>
        </Box>
        {/* 
         <Typography variant='h5' sx={{ fontWeight: 800, mb: 1 }}>Overview</Typography>
          <Typography variant='body1' sx={{ color: '#374151' }}>
            DirtViz is an open-source platform for visualizing environmental sensor networks. It combines a modern
            React frontend with a Python backend and a relational database to stream, store, and visualize sensor data in
            real time.
          </Typography>
        </Box> */}

        <Typography variant='h5' sx={{ fontWeight: 800, mb: 1 }}>
          Local Development
        </Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <Typography variant='subtitle2' sx={{ fontWeight: 800, mb: 1 }}>
              Frontend
            </Typography>
            <Box
              component='pre'
              sx={{ m: 0, p: 2, background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 1, overflow: 'auto' }}
            >
              {`cd frontend
npm install
npm run dev`}
            </Box>
          </Grid>
          <Grid item xs={12} md={6}>
            <Typography variant='subtitle2' sx={{ fontWeight: 800, mb: 1 }}>
              Backend
            </Typography>
            <Box
              component='pre'
              sx={{ m: 0, p: 2, background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 1, overflow: 'auto' }}
            >
              {`python -m venv .venv
source .venv/bin/activate  # (Windows: .venv\\Scripts\\activate)
pip install -r backend/requirements.txt
alembic upgrade head       # run migrations
python backend/wsgi.py`}
            </Box>
          </Grid>
        </Grid>
        <Grid container spacing={2} sx={{ mt: 2 }}>
          <Grid item xs={12} md={6}>
            <Typography variant='subtitle2' sx={{ fontWeight: 800, mb: 1 }}>
              Testing
            </Typography>
            <Box
              component='pre'
              sx={{ m: 0, p: 2, background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 1, overflow: 'auto' }}
            >
              {`cd backend
pytest -q`}
            </Box>
          </Grid>
          <Grid item xs={12} md={6}>
            <Typography variant='subtitle2' sx={{ fontWeight: 800, mb: 1 }}>
              Docker
            </Typography>
            <Box
              component='pre'
              sx={{ m: 0, p: 2, background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 1, overflow: 'auto' }}
            >
              {`docker-compose up --build -d
# Frontend at http://localhost:3000
# Backend at  http://localhost:8000`}
            </Box>
          </Grid>
        </Grid>
        <Typography variant='caption' sx={{ color: '#6B7280', display: 'block', mt: 1 }}>
          For Docker users, see docker-compose.yml at the repo root.
        </Typography>
        {/* </Box> */}
        {/*board setup section*/}

        {/* Learn more */}
        <Box id='learn' sx={{ textAlign: 'center', mb: { xs: 2, md: 4 } }}>
          <Stack direction='row' spacing={2} sx={{ justifyContent: 'center' }}>
            <Button
              component='a'
              href='https://github.com/jlab-sensing/DirtViz'
              target='_blank'
              rel='noreferrer'
              variant='contained'
              sx={{ backgroundColor: '#111827', color: '#FFFFFF', textTransform: 'none', fontWeight: 800 }}
            >
              View on GitHub
            </Button>
            <Button
              component='a'
              href='/tools/protobuf'
              variant='outlined'
              sx={{ borderColor: '#111827', color: '#111827', textTransform: 'none', fontWeight: 800 }}
            >
              Protobuf Decoder
            </Button>
            <Button
              component='a'
              href='https://sensors.soe.ucsc.edu/assets/pdf/madden2022smfcCurrentSense.pdf'
              target='_blank'
              rel='noreferrer'
              variant='text'
              sx={{ color: '#111827', textTransform: 'none', fontWeight: 800 }}
            >
              Read Research Paper
            </Button>
          </Stack>
        </Box>
      </Container>

      <LandingFooter />
    </Box>
  );
}

export default Docs;
