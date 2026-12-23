/**
 * Layout guard for the `audio-centering` spec: the root container must keep the
 * audio controls centered on both axes and fill the screen. This asserts the
 * styles rather than pixels, which is enough for a single-screen app.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import App from '../../App';

jest.mock('expo-audio');

it('centers the audio controls on both axes and fills the screen', async () => {
  await render(<App />);

  const style = StyleSheet.flatten(screen.getByTestId('app-root').props.style);

  expect(style).toEqual(
    expect.objectContaining({
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    }),
  );
});
