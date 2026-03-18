import { Routes, Route, Navigate } from 'react-router-dom';
import WizardShell from '@/components/wizard/WizardShell';
import StorybookPlayer from '@/components/storybook/StorybookPlayer';
import AdminLogin from '@/components/admin/AdminLogin';
import AdminRequireAuth from '@/components/admin/AdminRequireAuth';
import AdminShell from '@/components/admin/AdminShell';
import CharacterEditor from '@/components/admin/CharacterEditor';
import DestinationEditor from '@/components/admin/DestinationEditor';
import StoryTemplateEditor from '@/components/admin/StoryTemplateEditor';
import StoryEditor from '@/components/admin/StoryEditor';
import PlayerCharacterEditor from '@/components/admin/PlayerCharacterEditor';

export default function App() {
  return (
    <Routes>
      {/* Child-facing wizard */}
      <Route path="/" element={<WizardShell />} />
      <Route path="/storybook/:sessionId" element={<StorybookPlayer />} />

      {/* Admin */}
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin" element={<AdminRequireAuth />}>
        <Route index element={<Navigate to="/admin/characters" replace />} />
        <Route element={<AdminShell />}>
          <Route path="characters"        element={<CharacterEditor />} />
          <Route path="player-characters" element={<PlayerCharacterEditor />} />
          <Route path="stories"           element={<StoryEditor />} />
          <Route path="destinations"      element={<DestinationEditor />} />
          <Route path="templates"         element={<StoryTemplateEditor />} />
        </Route>
      </Route>
    </Routes>
  );
}
