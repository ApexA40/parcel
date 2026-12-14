/**
 * Keeps a crash inside one dashboard section from blanking the whole page: the section shows a short
 * note instead, and the rest of the page keeps working.
 */
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props { title: string; children: ReactNode }
interface State { failed: boolean }

export class SectionErrorBoundary extends Component<Props, State> {
    state: State = { failed: false };
    static getDerivedStateFromError(): State { return { failed: true }; }
    componentDidCatch(error: Error, info: ErrorInfo) { console.error(`${this.props.title} failed to show:`, error, info.componentStack); }
    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {this.props.title} couldn't be shown. The rest of the page is fine.{" "}
                <button className="font-medium underline" onClick={() => this.setState({ failed: false })}>Try again</button>
            </div>
        );
    }
}
