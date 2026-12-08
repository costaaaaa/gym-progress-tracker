import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, CircularProgress, Container, Typography } from '@mui/material';
import { usePageMeta } from '../hooks/usePageMeta';
import RequireLogin from '../components/Groups/RequireLogin';
import AdminExercises from '../components/Admin/AdminExercises';
import AdminReports from '../components/Admin/AdminReports';
import AdminGroups from '../components/Admin/AdminGroups';
import AdminTiers from '../components/Admin/AdminTiers';
import AdminSignupCodes from '../components/Admin/AdminSignupCodes';
import { listAdminExercises } from '../api/exercises';
import { TITLE_FONT_FAMILY } from '../utils/fonts';

// Area admin. Chi non è admin riceve 404 dal server e qui vede "pagina non trovata":
// il link compare solo agli admin (Account), ma la protezione vera è lato server.
// Le sezioni sono impilate: la build premium aggiunge la sua dopo <AdminExercises />.
const AdminContent = () => {
  const [allowed, setAllowed] = useState(null);

  useEffect(() => {
    listAdminExercises().then((res) => setAllowed(res.ok));
  }, []);

  if (allowed === null) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', p: 6 }}><CircularProgress /></Box>;
  }
  if (!allowed) {
    return <Typography sx={{ p: 4, textAlign: 'center', color: 'text.secondary' }}>Pagina non trovata.</Typography>;
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <AdminExercises />
      <AdminReports />
      <AdminGroups />
      <AdminTiers />
      <AdminSignupCodes />
    </Box>
  );
};

const Admin = () => {
  const { t } = useTranslation();
  usePageMeta(t('admin.meta.title'), t('admin.meta.description'));
  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Typography sx={{ fontFamily: TITLE_FONT_FAMILY, fontWeight: 700, fontSize: '1.375rem', mb: 3 }}>Admin</Typography>
      <RequireLogin>
        <AdminContent />
      </RequireLogin>
    </Container>
  );
};

export default Admin;
