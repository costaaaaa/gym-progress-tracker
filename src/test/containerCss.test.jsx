import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Box } from '@mui/material';
import { isInlineContainer, containerRulesOf } from './containerCss';

const RULE = { '@container (max-width: 19rem)': { flexWrap: 'wrap' } };

describe('helper dei test sulle query a contenitore', () => {
  it('una regola @container conta solo se sta su un discendente del contenitore, non sul contenitore stesso', () => {
    render(
      <>
        <Box data-testid="self" sx={{ containerType: 'inline-size', ...RULE }} />
        <Box data-testid="outer" sx={{ containerType: 'inline-size' }}><Box data-testid="inner" sx={RULE} /></Box>
        <Box data-testid="alone" sx={RULE} />
      </>
    );
    expect(isInlineContainer(screen.getByTestId('self'))).toBe(true);
    expect(containerRulesOf(screen.getByTestId('self'))).toEqual([]);
    expect(containerRulesOf(screen.getByTestId('inner'))).toEqual([{ query: '(max-width: 19rem)', body: expect.stringContaining('flex-wrap:wrap;') }]);
    expect(containerRulesOf(screen.getByTestId('alone'))).toEqual([]);
  });
});
