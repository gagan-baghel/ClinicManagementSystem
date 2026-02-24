import db from "@/lib/db";

export const reportService = {
    getDailyStats: async () => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const [todayAppointments, todayRevenue] = await Promise.all([
            db.appointment.count({
                where: { date: { gte: today } }
            }),
            db.bill.aggregate({
                where: { date: { gte: today } },
                _sum: { totalAmount: true }
            })
        ]);

        return {
            appointments: todayAppointments,
            revenue: todayRevenue._sum.totalAmount || 0
        };
    },

    // Stub for more complex aggregation if needed
};
