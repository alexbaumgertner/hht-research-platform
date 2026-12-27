import { Anchor, Stack, Text } from '@mantine/core';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import { formatRegistryAge, type TrialInfo } from '@/lib/materials';

const MAX_INTERVENTIONS = 3;
const MAX_COUNTRIES = 5;

type Props = {
  trial: TrialInfo | null | undefined;
  registryUrl: string | null;
};

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
      <Text component="span" fw={500}>
        {label}:
      </Text>{' '}
      {children}
    </Text>
  );
}

/** What a patient needs from a trial at a glance (spec 008 FR-008). Registry facts only. */
export function TrialFacts({ trial, registryUrl }: Props) {
  const t = useTranslations('Trial');
  const tMaterials = useTranslations('Materials');
  const tPublication = useTranslations('Publication');
  const locale = useLocale();

  const shorten = (values: string[], max: number) =>
    values.length > max
      ? `${values.slice(0, max).join(', ')} ${t('more', { count: values.length - max })}`
      : values.join(', ');

  const min = trial?.minimumAge ? formatRegistryAge(trial.minimumAge, locale) : null;
  const max = trial?.maximumAge ? formatRegistryAge(trial.maximumAge, locale) : null;
  const age =
    min && max
      ? `${min} – ${max}`
      : min
        ? t('ageFrom', { age: min })
        : max
          ? t('ageTo', { age: max })
          : null;
  const eligibility = [age, trial?.sex ? tPublication(`trialSex.${trial.sex}`) : null].filter(
    Boolean,
  );

  const phases = (trial?.phases ?? []).map((phase) =>
    phase.replace(/^Phase(?= \d)/, tPublication('trialPhaseLabel')),
  );

  return (
    <Stack gap={4}>
      {trial && trial.interventions.length > 0 ? (
        <Fact label={t('interventions')}>
          <span lang="en">{shorten(trial.interventions, MAX_INTERVENTIONS)}</span>
        </Fact>
      ) : null}
      {trial?.stage ? (
        <Fact label={t('stageLabel')}>
          {t(`stage.${trial.stage}`)} ({phases.join(', ')})
        </Fact>
      ) : null}
      {eligibility.length > 0 ? (
        <Fact label={t('eligibility')}>{eligibility.join(' · ')}</Fact>
      ) : null}
      {trial && trial.countries.length > 0 ? (
        <Fact label={t('countries')}>{shorten(trial.countries, MAX_COUNTRIES)}</Fact>
      ) : null}
      {registryUrl ? (
        <Anchor
          href={registryUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${t('registryLink')} ${tMaterials('opensInNewTab')}`}
          size="sm"
          fw={600}
          w="fit-content"
        >
          {t('registryLink')}
        </Anchor>
      ) : null}
    </Stack>
  );
}
