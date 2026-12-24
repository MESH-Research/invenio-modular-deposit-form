// Part of invenio-modular-deposit-form
// Copyright (C) 2023-2026, MESH Research
//
// invenio-modular-deposit-form is free software; you can redistribute it and/or modify it
// under the terms of the MIT License; see LICENSE file for more details.

import React from "react";
import { act, render, screen } from "@testing-library/react";
import { Formik } from "formik";
import { Provider } from "react-redux";
import { createStore } from "redux";

import { useLocalStorageRecovery } from "./useLocalStorageRecovery";

jest.mock("../helpers/utils", () => {
  const actual = jest.requireActual("../helpers/utils");
  return {
    ...actual,
    focusFirstElement: jest.fn(),
  };
});

const makeStore = (record = {}, fileEntries = {}) =>
  createStore(() => ({
    deposit: { record },
    files: { entries: fileEntries },
  }));

const RecoveryProbe = ({ userProfile, currentFormPage }) => {
  const recovery = useLocalStorageRecovery(userProfile, currentFormPage);
  return (
    <div>
      <span data-testid="recovery-asked">{String(recovery.recoveryAsked)}</span>
      <span data-testid="storage-present">{String(recovery.storageDataPresent)}</span>
    </div>
  );
};

const Harness = ({
  initialValues,
  store,
  userProfile = { id: "user-1" },
  currentFormPage = "files",
}) => (
  <Provider store={store}>
    <Formik initialValues={initialValues} onSubmit={jest.fn()}>
      {({ values, setFieldValue }) => (
        <div>
          <RecoveryProbe userProfile={userProfile} currentFormPage={currentFormPage} />
          <span data-testid="title">{values.metadata?.title ?? ""}</span>
          <button
            type="button"
            onClick={() => setFieldValue("metadata.title", "Edited title", false)}
          >
            edit
          </button>
        </div>
      )}
    </Formik>
  </Provider>
);

describe("useLocalStorageRecovery", () => {
  const defaultKey = "rdmDepositFormValues.user-1.undefined";
  const expiryKey = `${defaultKey}.expiresAt`;

  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/uploads/new?page=files");
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("prompts for recovery when saved values exist and autoRestore is not set", () => {
    window.localStorage.setItem(defaultKey, JSON.stringify({ metadata: { title: "Saved draft" } }));
    window.localStorage.setItem(expiryKey, String(Date.now() + 60_000));

    render(<Harness initialValues={{ metadata: { title: "" } }} store={makeStore()} />);

    expect(screen.getByTestId("recovery-asked")).toHaveTextContent("false");
    expect(screen.getByTestId("storage-present")).toHaveTextContent("true");
    expect(screen.getByTestId("title")).toHaveTextContent("");
  });

  it("auto-restores without prompting and strips autoRestore=1 from the URL", () => {
    window.history.replaceState(null, "", "/uploads/new?page=files&autoRestore=1");
    window.localStorage.setItem(
      defaultKey,
      JSON.stringify({ metadata: { title: "Recovered after Globus" } })
    );
    window.localStorage.setItem(expiryKey, String(Date.now() + 60_000));

    render(<Harness initialValues={{ metadata: { title: "" } }} store={makeStore()} />);

    expect(screen.getByTestId("recovery-asked")).toHaveTextContent("true");
    expect(screen.getByTestId("storage-present")).toHaveTextContent("true");
    expect(screen.getByTestId("title")).toHaveTextContent("Recovered after Globus");
    expect(window.location.search).toBe("?page=files");
  });

  it("clears expired default undefined storage entries past their TTL", () => {
    window.localStorage.setItem(defaultKey, JSON.stringify({ metadata: { title: "Stale draft" } }));
    window.localStorage.setItem(expiryKey, String(Date.now() - 1000));

    render(<Harness initialValues={{ metadata: { title: "" } }} store={makeStore()} />);

    expect(screen.getByTestId("recovery-asked")).toHaveTextContent("true");
    expect(screen.getByTestId("storage-present")).toHaveTextContent("false");
    expect(window.localStorage.getItem(defaultKey)).toBeNull();
    expect(window.localStorage.getItem(expiryKey)).toBeNull();
  });

  it("sets a 24h expiry key when autosaving an undefined draft", () => {
    const before = Date.now();
    render(<Harness initialValues={{ metadata: { title: "" } }} store={makeStore()} />);

    act(() => {
      screen.getByText("edit").click();
    });
    act(() => {
      jest.advanceTimersByTime(600);
    });

    const saved = JSON.parse(window.localStorage.getItem(defaultKey));
    const expiresAt = Number(window.localStorage.getItem(expiryKey));
    expect(saved.metadata.title).toBe("Edited title");
    expect(expiresAt).toBeGreaterThanOrEqual(before + 24 * 60 * 60 * 1000);
  });
});
