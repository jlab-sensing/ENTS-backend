import React, { useContext } from 'react';
import { Route, Routes, Navigate } from 'react-router-dom';
import Dashboard from './pages/dashboard/Dashboard';
import Profile from './pages/profile/Profile';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Map from './pages/map/Map';
import Contact from './pages/contact/Contact';
import Home from './pages/home/Home';
import Docs from './pages/docs/Docs';
import ProtobufDecoder from './pages/tools/ProtobufDecoder';
import Callback from './auth/Callback';
import AuthContextProvider, {AuthContext} from './auth/AuthContextProvider';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import AccountInfo from './pages/profile/components/AccountInfo';
import CellsList from './pages/profile/components/CellsList';
import LoggersList from './pages/profile/components/LoggersList';
import AlertsList from './pages/profile/components/AlertsList';
import PropTypes from 'prop-types';

const queryClient = new QueryClient();

function App() {
  const theme = createTheme({
    typography: {
      fontFamily: 'Nunito Sans, sans-serif',
    },
    components: {
      MuiTypography: {
        defaultProps: {
          variantMapping: {
            h1: 'h1',
            h2: 'h2',
            h3: 'h3',
            h4: 'h4',
            h5: 'h5',
            h6: 'h6',
            subtitle1: 'h2',
            subtitle2: 'h2',
            body1: 'span',
            body2: 'span',
          },
        },
      },
    },
  });

  const RequireAuth =({children}) => {
    const { user } = useContext(AuthContext);

    if (!user) {
      return <Navigate to="/" replace />;
    }
    return children;
  };

  RequireAuth.propTypes = {
    children: PropTypes.node.isRequired,
  };

  return (
    <QueryClientProvider client={queryClient}>
      <div className='App container-fluid px-0'>
        <AuthContextProvider>
          <ThemeProvider theme={theme}>
            <Routes>
              <Route path='/auth/callback' exact element={<Callback />} />
              <Route path='/profile' exact element={<Navigate replace to='/profile/cells' />} />
              <Route path='/profile' exact element={
                <RequireAuth>
                <Profile />
                </RequireAuth>}>
                <Route path='account' element={<AccountInfo />} />
                <Route path='cells' element={<CellsList />} />
                <Route path='loggers' element={<LoggersList />} />
                <Route path='alerts' element={<AlertsList />} />
              </Route>
              <Route path='/dashboard' exact element={<Dashboard />} />
              <Route path='/map' exact element={<Map />} />
              <Route path='/contact' exact element={<Contact />} />
              <Route path='/docs' exact element={<Docs />} />
              <Route path='/tools/protobuf' exact element={<ProtobufDecoder />} />
              <Route path='/' exact element={<Home />} />
              <Route path='*' element={<Navigate replace to='/' />} />
            </Routes>
          </ThemeProvider>
        </AuthContextProvider>
      </div>
    </QueryClientProvider>
  );
}

export default App;
