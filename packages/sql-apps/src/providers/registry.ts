/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { AgentAdapter, DeployTargetProvider, StackProvider } from "./interfaces";

export class ProviderRegistry {
    private readonly _stacks = new Map<string, StackProvider>();
    private readonly _targets = new Map<string, DeployTargetProvider>();
    private readonly _agents = new Map<string, AgentAdapter>();

    public registerStack(provider: StackProvider): void {
        this._stacks.set(provider.id, provider);
    }

    public getStack(id: string): StackProvider | undefined {
        return this._stacks.get(id);
    }

    public listStacks(): StackProvider[] {
        return Array.from(this._stacks.values());
    }

    public registerTarget(provider: DeployTargetProvider): void {
        this._targets.set(provider.id, provider);
    }

    public getTarget(id: string): DeployTargetProvider | undefined {
        return this._targets.get(id);
    }

    public listTargets(): DeployTargetProvider[] {
        return Array.from(this._targets.values());
    }

    public registerAgent(adapter: AgentAdapter): void {
        this._agents.set(adapter.id, adapter);
    }

    public getAgent(id: string): AgentAdapter | undefined {
        return this._agents.get(id);
    }

    public listAgents(): AgentAdapter[] {
        return Array.from(this._agents.values());
    }
}
