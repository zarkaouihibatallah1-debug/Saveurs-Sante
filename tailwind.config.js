module.exports = {
  content: ['./*.html', './assets/js/**/*.js'],
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: {
        ss: {
          cream: '#FAF6F0',
          slate: '#8899AD',
          slateDark: '#72859C',
          slateSoft: '#DCE3EC',
          brown: '#3D352E',
          muted: '#6E645B'
        }
      },
      fontFamily: {
        sans: ['Fredoka', 'Trebuchet MS', 'Verdana', 'sans-serif'],
        rounded: ['Fredoka', 'Trebuchet MS', 'Verdana', 'sans-serif']
      },
      borderRadius: { ss: '24px', pill: '999px' },
      transitionTimingFunction: { ss: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    }
  },
  plugins: []
};
