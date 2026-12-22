// CRACO configuration to enable Tailwind CSS in Create React App
// without ejecting, and map React Router v7 CJS entrypoints for Jest.
module.exports = {
  style: {
    postcss: {
      plugins: [
        require('tailwindcss'),
        require('autoprefixer'),
      ],
    },
  },
  jest: {
    configure: (jestConfig) => {
      jestConfig.moduleNameMapper = {
        ...(jestConfig.moduleNameMapper || {}),
        '^react-router-dom$': '<rootDir>/node_modules/react-router-dom/dist/index.js',
        '^react-router/dom$': '<rootDir>/node_modules/react-router/dist/development/dom-export.js',
        '^react-router$': '<rootDir>/node_modules/react-router/dist/development/index.js',
      };
      return jestConfig;
    },
  },
};
