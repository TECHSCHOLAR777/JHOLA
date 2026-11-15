// One place that wires Preact + htm. Everything else imports from here.
import { h, render, Fragment } from '/vendor/preact-10.29.8.module.js';
import { useState, useEffect, useRef, useMemo, useCallback, useReducer, useLayoutEffect } from '/vendor/preact-hooks-10.29.8.module.js';
import htm from '/vendor/htm-3.1.1.module.js';

export const html = htm.bind(h);
export { h, render, Fragment, useState, useEffect, useRef, useMemo, useCallback, useReducer, useLayoutEffect };
