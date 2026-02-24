/**
 * Reusable loading skeleton components
 */

import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent, CardHeader } from '@/components/ui/card';

/**
 * Skeleton for dashboard stats cards
 */
export function StatSkeleton() {
    return (
        <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <Skeleton className="h-4 w-[100px]" />
                <Skeleton className="h-4 w-4 rounded-full" />
            </CardHeader>
            <CardContent>
                <Skeleton className="h-8 w-[120px] mb-2" />
                <Skeleton className="h-3 w-[150px]" />
            </CardContent>
        </Card>
    );
}

/**
 * Skeleton for data tables
 */
interface TableSkeletonProps {
    rows?: number;
    columns?: number;
}

export function TableSkeleton({ rows = 5, columns = 5 }: TableSkeletonProps) {
    return (
        <div className="space-y-3">
            {/* Header */}
            <div className="flex gap-4 pb-3 border-b">
                {Array.from({ length: columns }).map((_, i) => (
                    <Skeleton key={i} className="h-4 flex-1" />
                ))}
            </div>

            {/* Rows */}
            {Array.from({ length: rows }).map((_, rowIndex) => (
                <div key={rowIndex} className="flex gap-4 py-3">
                    {Array.from({ length: columns }).map((_, colIndex) => (
                        <Skeleton key={colIndex} className="h-4 flex-1" />
                    ))}
                </div>
            ))}
        </div>
    );
}

/**
 * Skeleton for card layouts
 */
export function CardSkeleton() {
    return (
        <Card>
            <CardHeader>
                <Skeleton className="h-5 w-[200px] mb-2" />
                <Skeleton className="h-4 w-[300px]" />
            </CardHeader>
            <CardContent className="space-y-3">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
            </CardContent>
        </Card>
    );
}

/**
 * Skeleton for forms
 */
interface FormSkeletonProps {
    fields?: number;
}

export function FormSkeleton({ fields = 4 }: FormSkeletonProps) {
    return (
        <div className="space-y-4">
            {Array.from({ length: fields }).map((_, i) => (
                <div key={i} className="space-y-2">
                    <Skeleton className="h-4 w-[100px]" />
                    <Skeleton className="h-10 w-full" />
                </div>
            ))}
            <Skeleton className="h-10 w-[120px]" />
        </div>
    );
}

/**
 * Skeleton for patient/appointment cards
 */
export function PatientCardSkeleton() {
    return (
        <Card>
            <CardContent className="pt-6">
                <div className="flex items-start gap-4">
                    <Skeleton className="h-12 w-12 rounded-full" />
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-5 w-[150px]" />
                        <Skeleton className="h-4 w-[200px]" />
                        <div className="flex gap-2 mt-2">
                            <Skeleton className="h-6 w-[80px] rounded-full" />
                            <Skeleton className="h-6 w-[80px] rounded-full" />
                        </div>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}

/**
 * Skeleton for list items
 */
interface ListSkeletonProps {
    items?: number;
}

export function ListSkeleton({ items = 5 }: ListSkeletonProps) {
    return (
        <div className="space-y-3">
            {Array.from({ length: items }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 p-3 border rounded-lg">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-[180px]" />
                        <Skeleton className="h-3 w-[120px]" />
                    </div>
                    <Skeleton className="h-8 w-[80px]" />
                </div>
            ))}
        </div>
    );
}

/**
 * Skeleton for dashboard overview
 */
export function DashboardSkeleton() {
    return (
        <div className="space-y-6">
            {/* Stats Grid */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <StatSkeleton />
                <StatSkeleton />
                <StatSkeleton />
                <StatSkeleton />
            </div>

            {/* Recent Activity */}
            <Card>
                <CardHeader>
                    <Skeleton className="h-6 w-[150px]" />
                </CardHeader>
                <CardContent>
                    <ListSkeleton items={3} />
                </CardContent>
            </Card>
        </div>
    );
}

/**
 * Full page loading skeleton
 */
export function PageSkeleton() {
    return (
        <div className="space-y-6 p-6">
            <div className="flex justify-between items-center">
                <Skeleton className="h-8 w-[200px]" />
                <Skeleton className="h-10 w-[120px]" />
            </div>
            <TableSkeleton rows={8} columns={6} />
        </div>
    );
}
