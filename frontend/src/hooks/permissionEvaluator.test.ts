import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePermission, evaluateAnyPermission } from './permissionEvaluator.ts';

test('unauthenticated or null user always fails closed', () => {
    assert.equal(evaluatePermission(null, 'students.view'), false);
    assert.equal(evaluatePermission(undefined, 'students.view'), false);
    assert.equal(evaluateAnyPermission(null, ['students.view', 'finance.view']), false);
});

test('admin with empty or missing permissions array fails closed (never falls back to role === admin)', () => {
    assert.equal(evaluatePermission({ role: 'admin', permissions: [] }, 'students.manage'), false);
    assert.equal(evaluatePermission({ role: 'admin', permissions: undefined }, 'roles.manage'), false);
    assert.equal(evaluatePermission({ role: 'admin', permissions: null }, 'finance.manage'), false);
});

test('Bursar receives only explicitly granted permissions', () => {
    const bursar = {
        role: 'admin',
        permissions: ['students.view', 'finance.view', 'finance.manage', 'communications.send'],
    };
    assert.equal(evaluatePermission(bursar, 'finance.manage'), true);
    assert.equal(evaluatePermission(bursar, 'communications.send'), true);
    assert.equal(evaluatePermission(bursar, 'teachers.manage'), false);
    assert.equal(evaluatePermission(bursar, 'roles.manage'), false);
    assert.equal(evaluateAnyPermission(bursar, ['roles.manage', 'finance.view']), true);
    assert.equal(evaluateAnyPermission(bursar, ['roles.manage', 'academics.manage']), false);
});

test('Exam Officer (teacher base role) receives granted academic permissions', () => {
    const examOfficer = {
        role: 'teacher',
        permissions: ['students.view', 'academics.manage', 'scores.enter', 'reports.publish'],
    };
    assert.equal(evaluatePermission(examOfficer, 'academics.manage'), true);
    assert.equal(evaluatePermission(examOfficer, 'reports.publish'), true);
    assert.equal(evaluatePermission(examOfficer, 'students.manage'), false);
});

test('platform admin and superuser have full access', () => {
    assert.equal(evaluatePermission({ role: 'admin', is_platform_admin: true, permissions: [] }, 'roles.manage'), true);
    assert.equal(evaluatePermission({ role: 'admin', is_superuser: true, permissions: [] }, 'finance.manage'), true);
});
