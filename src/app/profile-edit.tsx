import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar, Button, Card, Chip, Header, Icon, IconButton, Input, Loading, LocalityField, Screen, Section, Sheet, SmartImage, Text, useFeedback } from '../components/ui';
import type { ProfileDetails } from '../domain/types';
import { backend } from '../services/backend';
import { friendlyError } from '../services/backend/errors';
import { pickImage } from '../services/media';
import { useApp } from '../state/AppProvider';
import { colors, radius, spacing, fs } from '../theme/tokens';

export default function EditProfile() {
  const { session, refreshProfile } = useApp();
  const fb = useFeedback();
  const [d, setD] = useState<ProfileDetails | null>(null);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [phone, setPhone] = useState('');
  const [locality, setLocality] = useState<string | null>(null);
  const [skills, setSkills] = useState<string[]>([]);
  const [skill, setSkill] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [isBusiness, setIsBusiness] = useState(false);
  const [bizName, setBizName] = useState('');
  const [bizInfo, setBizInfo] = useState('');
  const [saving, setSaving] = useState(false);
  const [qOpen, setQOpen] = useState(false);
  const [q, setQ] = useState({ title: '', issuer: '', year: '' });
  const [pOpen, setPOpen] = useState(false);
  const [p, setP] = useState<{ uri: string | null; title: string; description: string }>({ uri: null, title: '', description: '' });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const x = await backend.getProfileDetails(session!.userId);
    setD(x);
    return x;
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async data load; state is set after the request resolves
    load().then((x) => {
      setName(x.profile.name);
      setBio(x.profile.bio);
      setPhone(x.profile.phone ?? '');
      setLocality(x.profile.locality);
      setSkills(x.profile.skills);
      setAvatar(x.profile.avatarUrl);
      setIsBusiness(!!x.profile.businessName);
      setBizName(x.profile.businessName ?? '');
      setBizInfo(x.profile.businessInfo ?? '');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!d) return <Screen header={<Header title="Edit profile" />}><Loading /></Screen>;

  const save = async () => {
    if (name.trim().length < 2) return fb.toast('Please enter your name', { tone: 'error' });
    setSaving(true);
    try {
      await backend.updateProfile({
        name,
        bio,
        phone: phone.trim() || null,
        locality,
        skills,
        avatarUrl: avatar,
        businessName: isBusiness ? bizName : null,
        businessInfo: isBusiness ? bizInfo : null,
      });
      await refreshProfile();
      fb.toast('Profile saved');
      router.back();
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const changePhoto = async () => {
    try {
      const img = await pickImage();
      if (!img) return;
      setBusy(true);
      setAvatar(await backend.uploadFile(img, 'avatars'));
    } catch (e) {
      fb.toast(friendlyError(e), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const addSkill = () => {
    const s = skill.trim();
    if (s && !skills.includes(s) && skills.length < 20) setSkills([...skills, s.slice(0, 40)]);
    setSkill('');
  };

  return (
    <Screen header={<Header title="Edit profile" />} footer={<Button title="Save profile" size="lg" full loading={saving} onPress={save} testID="save-profile" />}>
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Avatar name={name || '?'} url={avatar} size={88} />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button title={avatar ? 'Change photo' : 'Add photo'} variant="secondary" size="sm" icon="camera-outline" loading={busy} onPress={changePhoto} />
          {avatar ? <Button title="Remove" variant="ghost" size="sm" onPress={() => setAvatar(null)} /> : null}
        </View>
      </View>

      <View style={{ gap: spacing.lg, marginTop: spacing.xl }}>
        <Input label="Name" value={name} onChangeText={setName} maxLength={60} testID="edit-name" />
        <Input label="Short bio" value={bio} onChangeText={setBio} multiline maxLength={500} counter placeholder="A sentence or two about you and what you enjoy helping with." testID="edit-bio" />
        <LocalityField label="Your locality (optional)" value={locality} onChange={setLocality} allowClear placeholder="Helps sort jobs near you" />
        <Input label="Phone (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={30} helper="Never shown publicly. No verification needed." />
      </View>

      <Section title="Skills">
        <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Input value={skill} onChangeText={setSkill} placeholder="e.g. Furniture assembly" onSubmitEditing={addSkill} returnKeyType="done" maxLength={40} testID="skill-input" />
          </View>
          <Button title="Add" variant="secondary" onPress={addSkill} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {skills.map((s) => <Chip key={s} label={s} icon="close" onPress={() => setSkills(skills.filter((x) => x !== s))} />)}
          {!skills.length ? <Text variant="caption">No skills added yet — that’s fine.</Text> : null}
        </View>
      </Section>

      <Section title="Qualifications (optional)" action={<Button title="Add" size="sm" variant="ghost" icon="add" onPress={() => setQOpen(true)} />}>
        {d.qualifications.length ? (
          <Card style={{ gap: spacing.sm }}>
            {d.qualifications.map((x) => (
              <View key={x.id} style={styles.itemRow}>
                <Icon name="ribbon-outline" size={18} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{x.title}</Text>
                  <Text variant="caption">{[x.issuer, x.year].filter(Boolean).join(' · ')}</Text>
                </View>
                <IconButton icon="trash-outline" label="Remove qualification" color={colors.textSecondary} onPress={async () => { await backend.removeQualification(x.id); load(); }} />
              </View>
            ))}
          </Card>
        ) : (
          <Text variant="caption">Certificates or courses you’d like to mention. They’re shown as self-declared.</Text>
        )}
      </Section>

      <Section title="Portfolio (optional)" action={<Button title="Add" size="sm" variant="ghost" icon="add" onPress={() => setPOpen(true)} />}>
        {d.portfolio.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            {d.portfolio.map((x) => (
              <View key={x.id} style={{ width: '47%', gap: 4 }}>
                <SmartImage uri={x.photoUrl} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md }} />
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text variant="bodyStrong" style={{ flex: 1, fontSize: fs(15) }} numberOfLines={1}>{x.title}</Text>
                  <IconButton icon="trash-outline" label="Remove item" size={18} color={colors.textSecondary} onPress={async () => { await backend.removePortfolioItem(x.id); load(); }} />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <Text variant="caption">Photos of previous work. Completely optional.</Text>
        )}
      </Section>

      <Section title="Business">
        <Pressable onPress={() => setIsBusiness(!isBusiness)} style={styles.toggle} accessibilityRole="switch" accessibilityState={{ checked: isBusiness }}>
          <Icon name={isBusiness ? 'checkbox' : 'square-outline'} size={22} color={colors.primary} />
          <Text variant="body" style={{ flex: 1 }}>I post jobs for a business</Text>
        </Pressable>
        {isBusiness ? (
          <View style={{ gap: spacing.md }}>
            <Input label="Business name" value={bizName} onChangeText={setBizName} maxLength={80} />
            <Input label="About the business (optional)" value={bizInfo} onChangeText={setBizInfo} multiline maxLength={300} counter />
          </View>
        ) : null}
      </Section>

      <Sheet visible={qOpen} onClose={() => setQOpen(false)} title="Add a qualification" footer={
        <Button title="Add qualification" style={{ flex: 1 }} onPress={async () => {
          try {
            await backend.addQualification({ title: q.title, issuer: q.issuer.trim() || null, year: q.year ? parseInt(q.year, 10) : null });
            setQ({ title: '', issuer: '', year: '' });
            setQOpen(false);
            load();
          } catch (e) {
            fb.toast(friendlyError(e), { tone: 'error' });
          }
        }} />
      }>
        <View style={{ gap: spacing.md }}>
          <Input label="Qualification or certificate" value={q.title} onChangeText={(t) => setQ({ ...q, title: t })} maxLength={100} />
          <Input label="Issued by (optional)" value={q.issuer} onChangeText={(t) => setQ({ ...q, issuer: t })} maxLength={100} />
          <Input label="Year (optional)" value={q.year} onChangeText={(t) => setQ({ ...q, year: t.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={4} />
          <Text variant="caption">Odd Job doesn’t verify qualifications during the beta. They’ll be shown as self-declared.</Text>
        </View>
      </Sheet>

      <Sheet visible={pOpen} onClose={() => setPOpen(false)} title="Add to portfolio" footer={
        <Button title="Add item" style={{ flex: 1 }} loading={busy} onPress={async () => {
          if (!p.uri) return fb.toast('Choose a photo first', { tone: 'error' });
          try {
            setBusy(true);
            await backend.addPortfolioItem({ photoUri: p.uri, title: p.title, description: p.description.trim() || null });
            setP({ uri: null, title: '', description: '' });
            setPOpen(false);
            load();
          } catch (e) {
            fb.toast(friendlyError(e), { tone: 'error' });
          } finally {
            setBusy(false);
          }
        }} />
      }>
        <View style={{ gap: spacing.md }}>
          {p.uri ? <SmartImage uri={p.uri} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md }} /> : null}
          <Button title={p.uri ? 'Choose a different photo' : 'Choose a photo'} variant="secondary" icon="image-outline" onPress={async () => {
            try {
              const img = await pickImage();
              if (img) setP({ ...p, uri: await backend.uploadFile(img, 'portfolio') });
            } catch (e) {
              fb.toast(friendlyError(e), { tone: 'error' });
            }
          }} />
          <Input label="Title" value={p.title} onChangeText={(t) => setP({ ...p, title: t })} maxLength={80} />
          <Input label="Description (optional)" value={p.description} onChangeText={(t) => setP({ ...p, description: t })} multiline maxLength={300} />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
});
